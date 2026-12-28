//! Hotspot networking: one TCP port on the host, UDP broadcast to find it.
//! Each request is one JSON line, optionally followed by `size` raw bytes.
//! Every request carries the host's six-digit pairing code.
use crate::sandbox::Sandbox;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::future::Future;
use std::net::SocketAddr;
use std::pin::Pin;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream, UdpSocket};
use tokio::sync::{broadcast, Mutex};
use tokio::time::timeout;

pub const PORT: u16 = 47810;
pub const DISCOVERY_PORT: u16 = 47811;
const MAX_LINE: u64 = 64 * 1024;
const MAX_FILE: u64 = 2 * 1024 * 1024 * 1024;
const MAX_FRAME: u64 = 4 * 1024 * 1024;

pub type AskFn = Arc<dyn Fn(String, String) -> Pin<Box<dyn Future<Output = Result<String>> + Send>> + Send + Sync>;
pub type EventFn = Arc<dyn Fn(Value) + Send + Sync>;
pub type Frame = Arc<(String, Vec<u8>)>;

pub struct HostConfig {
    pub name: String,
    pub code: String,
    pub sandbox: Sandbox,
    pub ask: AskFn,
    pub events: EventFn,
    pub frames: broadcast::Sender<Frame>,
}

/// Running host; dropping it closes the port and all connections.
pub struct Host {
    pub port: u16,
    tasks: Vec<tokio::task::JoinHandle<()>>,
}

impl Drop for Host {
    fn drop(&mut self) {
        self.tasks.iter().for_each(|t| t.abort());
    }
}

struct Guard {
    bad: AtomicU32,
    since: Mutex<Instant>,
}

pub async fn host(cfg: HostConfig, port: u16, discovery: Option<u16>) -> Result<Host> {
    let listener = TcpListener::bind(("0.0.0.0", port)).await?;
    let port = listener.local_addr()?.port();
    let cfg = Arc::new(cfg);
    let guard = Arc::new(Guard { bad: AtomicU32::new(0), since: Mutex::new(Instant::now()) });
    let mut tasks = Vec::new();
    if let Some(dp) = discovery {
        let udp = UdpSocket::bind(("0.0.0.0", dp)).await?;
        let reply = json!({"orion": cfg.name, "port": port}).to_string();
        tasks.push(tokio::spawn(async move {
            let mut buf = [0u8; 64];
            while let Ok((n, from)) = udp.recv_from(&mut buf).await {
                if &buf[..n] == b"ORION?" {
                    let _ = udp.send_to(reply.as_bytes(), from).await;
                }
            }
        }));
    }
    tasks.push(tokio::spawn(async move {
        let mut conns = tokio::task::JoinSet::new();
        while let Ok((s, peer)) = listener.accept().await {
            while conns.try_join_next().is_some() {}
            if conns.len() >= 16 {
                continue;
            }
            let (cfg, guard) = (cfg.clone(), guard.clone());
            conns.spawn(async move {
                let _ = serve(s, peer, cfg, guard).await;
            });
        }
    }));
    Ok(Host { port, tasks })
}

async fn read_line<R: tokio::io::AsyncBufRead + Unpin>(r: &mut R) -> Result<Value> {
    let mut line = String::new();
    r.take(MAX_LINE).read_line(&mut line).await?;
    if !line.ends_with('\n') {
        bail!("bad message");
    }
    Ok(serde_json::from_str(&line)?)
}

async fn write_line<W: tokio::io::AsyncWrite + Unpin>(w: &mut W, v: &Value) -> Result<()> {
    w.write_all(format!("{v}\n").as_bytes()).await?;
    Ok(())
}

async fn serve(s: TcpStream, peer: SocketAddr, cfg: Arc<HostConfig>, guard: Arc<Guard>) -> Result<()> {
    let (r, mut w) = s.into_split();
    let mut r = BufReader::new(r);
    let req = timeout(Duration::from_secs(15), read_line(&mut r)).await??;
    {
        let mut since = guard.since.lock().await;
        if since.elapsed() > Duration::from_secs(60) {
            *since = Instant::now();
            guard.bad.store(0, Ordering::Relaxed);
        }
    }
    if guard.bad.load(Ordering::Relaxed) >= 10 {
        return write_line(&mut w, &json!({"error": "too many wrong codes, wait a minute"})).await;
    }
    if req["code"].as_str() != Some(cfg.code.as_str()) {
        guard.bad.fetch_add(1, Ordering::Relaxed);
        tokio::time::sleep(Duration::from_millis(500)).await;
        return write_line(&mut w, &json!({"error": "wrong pairing code"})).await;
    }
    let from: String = req["from"].as_str().unwrap_or("Guest").chars().take(32).collect();
    let text: String = req["text"].as_str().unwrap_or("").chars().take(4000).collect();
    match req["op"].as_str() {
        Some("hello") => write_line(&mut w, &json!({"name": cfg.name})).await?,
        Some("chat") => {
            (cfg.events)(json!({"kind":"chat","from":from,"text":text,"peer":peer.ip().to_string(),"reply":req["reply"]}));
            write_line(&mut w, &json!({"ok":true})).await?;
        }
        Some("ask") => {
            let out = match (cfg.ask)(from, text).await {
                Ok(t) => json!({"text": t}),
                Err(e) => json!({"error": e.to_string()}),
            };
            write_line(&mut w, &out).await?;
        }
        Some("file") => {
            let size = req["size"].as_u64().filter(|n| *n <= MAX_FILE).ok_or_else(|| anyhow!("bad size"))?;
            let path = cfg.sandbox.new_file("received", req["name"].as_str().unwrap_or("file"))?;
            let mut f = tokio::fs::File::create_new(&path).await?;
            let mut left = (&mut r).take(size);
            let copied = tokio::io::copy(&mut left, &mut f).await;
            f.flush().await?;
            if !matches!(copied, Ok(n) if n == size) {
                let _ = std::fs::remove_file(&path);
                bail!("file transfer interrupted");
            }
            let name = path.file_name().unwrap_or_default().to_string_lossy().to_string();
            (cfg.events)(json!({"kind":"file","from":from,"name":name,"size":size,"peer":peer.ip().to_string()}));
            write_line(&mut w, &json!({"ok":true})).await?;
        }
        Some("watch") => {
            let mut rx = cfg.frames.subscribe();
            write_line(&mut w, &json!({"ok":true})).await?;
            (cfg.events)(json!({"kind":"viewer","from":from}));
            loop {
                match rx.recv().await {
                    Ok(frame) => {
                        write_line(&mut w, &json!({"type":frame.0,"size":frame.1.len()})).await?;
                        timeout(Duration::from_secs(10), w.write_all(&frame.1)).await??;
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => {}
                    Err(_) => break,
                }
            }
        }
        _ => write_line(&mut w, &json!({"error":"unknown request"})).await?,
    }
    Ok(())
}

async fn connect(addr: &str) -> Result<TcpStream> {
    let addr = if addr.contains(':') { addr.to_string() } else { format!("{addr}:{PORT}") };
    Ok(timeout(Duration::from_secs(6), TcpStream::connect(addr)).await??)
}

fn check(v: Value) -> Result<Value> {
    match v["error"].as_str() {
        Some(e) => bail!("{e}"),
        None => Ok(v),
    }
}

/// One request, one reply line.
pub async fn request(addr: &str, req: Value) -> Result<Value> {
    let (r, mut w) = connect(addr).await?.into_split();
    write_line(&mut w, &req).await?;
    check(timeout(Duration::from_secs(600), read_line(&mut BufReader::new(r))).await??)
}

pub async fn send_file(addr: &str, code: &str, from: &str, path: &std::path::Path) -> Result<()> {
    let mut f = tokio::fs::File::open(path).await?;
    let size = f.metadata().await?.len();
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let (r, mut w) = connect(addr).await?.into_split();
    write_line(&mut w, &json!({"op":"file","code":code,"from":from,"name":name,"size":size})).await?;
    let sent = tokio::io::copy(&mut f, &mut w).await;
    let reply = timeout(Duration::from_secs(30), read_line(&mut BufReader::new(r))).await??;
    check(reply)?;
    sent?;
    Ok(())
}

/// Receive the host's stream until it closes or the task is aborted.
pub async fn watch(addr: &str, code: &str, from: &str, mut on_frame: impl FnMut(String, Vec<u8>)) -> Result<()> {
    let (r, mut w) = connect(addr).await?.into_split();
    let mut r = BufReader::new(r);
    write_line(&mut w, &json!({"op":"watch","code":code,"from":from})).await?;
    check(read_line(&mut r).await?)?;
    loop {
        let head = read_line(&mut r).await?;
        let size = head["size"].as_u64().filter(|n| *n <= MAX_FRAME).ok_or_else(|| anyhow!("bad frame"))?;
        let mut data = vec![0; size as usize];
        r.read_exact(&mut data).await?;
        on_frame(head["type"].as_str().unwrap_or("").to_string(), data);
    }
}

/// Broadcast on the local network and collect hosts that answer.
pub async fn discover() -> Result<Vec<(String, String)>> {
    let udp = UdpSocket::bind(("0.0.0.0", 0)).await?;
    udp.set_broadcast(true)?;
    udp.send_to(b"ORION?", ("255.255.255.255", DISCOVERY_PORT)).await?;
    let mut found = Vec::new();
    let mut buf = [0u8; 256];
    let end = tokio::time::Instant::now() + Duration::from_millis(1500);
    while let Ok(Ok((n, from))) = tokio::time::timeout_at(end, udp.recv_from(&mut buf)).await {
        if let Ok(v) = serde_json::from_slice::<Value>(&buf[..n]) {
            if let (Some(name), Some(port)) = (v["orion"].as_str(), v["port"].as_u64()) {
                found.push((name.to_string(), format!("{}:{port}", from.ip())));
            }
        }
    }
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn chat_ask_file_stream() {
        let t = std::env::temp_dir().join(format!("orion-net-{}", std::process::id()));
        let sandbox = Sandbox::open(&t).unwrap();
        let (frames, _) = broadcast::channel(4);
        let seen = Arc::new(std::sync::Mutex::new(Vec::new()));
        let s2 = seen.clone();
        let h = host(
            HostConfig {
                name: "h".into(), code: "123456".into(), sandbox: sandbox.clone(), frames: frames.clone(),
                ask: Arc::new(|_, t| Box::pin(async move { Ok(format!("echo {t}")) })),
                events: Arc::new(move |v| s2.lock().unwrap().push(v)),
            }, 0, None).await.unwrap();
        let a = format!("127.0.0.1:{}", h.port);
        assert!(request(&a, json!({"op":"ask","code":"000000","text":"x"})).await.is_err());
        let r = request(&a, json!({"op":"ask","code":"123456","text":"hi"})).await.unwrap();
        assert_eq!(r["text"], "echo hi");
        request(&a, json!({"op":"chat","code":"123456","from":"b","text":"yo"})).await.unwrap();
        let src = t.join("chat/pic.bin");
        std::fs::write(&src, vec![7u8; 300_000]).unwrap();
        send_file(&a, "123456", "b", &src).await.unwrap();
        assert_eq!(std::fs::read(t.join("received/pic.bin")).unwrap().len(), 300_000);
        assert_eq!(seen.lock().unwrap().len(), 2);

        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let a2 = a.clone();
        let w = tokio::spawn(async move { watch(&a2, "123456", "v", |k, d| { let _ = tx.send((k, d)); }).await });
        while frames.receiver_count() == 0 { tokio::time::sleep(Duration::from_millis(10)).await; }
        frames.send(Arc::new(("jpeg".into(), vec![1, 2, 3]))).unwrap();
        assert_eq!(rx.recv().await.unwrap(), ("jpeg".to_string(), vec![1, 2, 3]));
        drop(h);
        w.abort();
        std::fs::remove_dir_all(t).unwrap();
    }
}
