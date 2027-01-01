mod more;
mod radio;

use base64::Engine as _;
use orion_core::{auth, engine::Engine, identity::{self, Identity}, models, net, sandbox::Sandbox};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{ipc::InvokeBody, AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt};

const MOBILE: bool = cfg!(any(target_os = "android", target_os = "ios"));

type Res<T> = Result<T, String>;
fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
struct Settings {
    username: String,
    theme: String,
    internet: bool,
    choose: bool,
    active: Option<String>,
    always: bool,
    idle: u32,
    volume: f64,
    music: Option<String>,
    background: Option<String>,
    /// small data: URL; empty means the generated one
    #[serde(default)]
    avatar: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            username: "Lemon".into(), theme: "wo".into(), internet: false, choose: false, active: None,
            always: false, idle: 60, volume: 0.45, music: None, background: None, avatar: String::new(),
        }
    }
}

struct Hosting {
    _net: net::Host,
    /// Bluetooth visibility ends when this is dropped.
    _ble: Option<radio::Visible>,
    info: Value,
}

struct App {
    sb: Sandbox,
    engine: Engine,
    settings: Mutex<Settings>,
    history: Mutex<Vec<(String, String)>>,
    temp_until: Mutex<Option<Instant>>,
    cli: Mutex<Option<tokio::task::JoinHandle<()>>>,
    hosting: tokio::sync::Mutex<Option<Hosting>>,
    frames: tokio::sync::broadcast::Sender<net::Frame>,
    watching: Mutex<Option<tauri::async_runtime::JoinHandle<()>>>,
    cancel: AtomicBool,
    downloading: AtomicBool,
    tts: Mutex<Option<std::process::Child>>,
    tray: AtomicBool,
    signed_in: AtomicBool,
    identity: Mutex<Option<Arc<Identity>>>,
    /// the AI chat being written to
    session: Mutex<String>,
    boards: more::Tasks,
    cams: more::Tasks,
}

type S<'a> = State<'a, Arc<App>>;

impl App {
    fn me(&self) -> Res<Arc<Identity>> {
        self.identity.lock().unwrap().clone().ok_or_else(|| "Sign in first.".to_string())
    }

    fn settings(&self) -> Settings {
        self.settings.lock().unwrap().clone()
    }

    fn update(&self, f: impl FnOnce(&mut Settings)) -> Res<Settings> {
        let mut g = self.settings.lock().unwrap();
        f(&mut g);
        let p = self.sb.resolve("settings.json").map_err(err)?;
        std::fs::write(p, serde_json::to_vec_pretty(&*g).map_err(err)?).map_err(err)?;
        Ok(g.clone())
    }

    fn access(&self) -> &'static str {
        if self.settings.lock().unwrap().always {
            "always"
        } else if self.temp_until.lock().unwrap().is_some_and(|t| t > Instant::now()) {
            "temp"
        } else {
            ""
        }
    }

    fn model_path(&self, id: &str) -> Res<std::path::PathBuf> {
        if !id.starts_with("file:") {
            models::find(id).map_err(err)?;
        }
        self.sb.resolve(&format!("models/{}.gguf", more::stem(id))).map_err(err)
    }

    /// The vision file beside a model, when it can see.
    fn projector(&self, id: &str) -> Option<std::path::PathBuf> {
        let p = self.sb.resolve(&format!("models/{}", models::projector_name(&more::stem(id)))).ok()?;
        p.is_file().then_some(p)
    }

    fn installed(&self) -> Vec<String> {
        let listed = models::CATALOG.iter().map(|m| m.id.to_string());
        let own = more::custom(self).into_iter().filter_map(|m| m["id"].as_str().map(String::from));
        listed.chain(own).filter(|id| self.model_path(id).is_ok_and(|p| p.is_file())).collect()
    }

    fn active_id(&self) -> Res<String> {
        let have = self.installed();
        let id = self
            .settings()
            .active
            .filter(|a| have.contains(a))
            .or_else(|| have.first().cloned())
            .ok_or("No model installed yet. Open Models to download one.")?;
        Ok(id)
    }

    /// `remember` keeps the exchange as context for the local conversation.
    async fn answer(&self, app: Option<AppHandle>, text: String, remember: bool, image: Option<Vec<u8>>) -> Res<String> {
        let id = self.active_id()?;
        let model = self.model_path(&id)?;
        let picture = match image {
            Some(data) => Some((self.projector(&id).ok_or("This model cannot see. Switch to a vision model.")?, data)),
            None => None,
        };
        let user = self.settings().username;
        let mut turns = vec![(
            "system".to_string(),
            format!("You are Orion, a helpful assistant running offline on the user's device. The user is {user}. Answer briefly."),
        )];
        if remember {
            let history = self.history.lock().unwrap();
            // the model gets the last few turns; the whole chat is kept on disk
            turns.extend(history.iter().skip(history.len().saturating_sub(8)).cloned());
        }
        turns.push(("user".into(), text.clone()));
        let out = self
            .engine
            .chat(model, turns, picture, move |piece| {
                if let Some(a) = &app {
                    let _ = a.emit("token", piece);
                }
            })
            .await
            .map_err(err)?;
        if remember {
            more::remember(self, &text, &out);
        }
        Ok(out)
    }
}

fn hardware() -> (f64, usize) {
    let mut s = sysinfo::System::new();
    s.refresh_memory();
    let cpus = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1);
    (s.total_memory() as f64 / 1_073_741_824.0, cpus)
}

#[tauri::command]
fn state(app: S<'_>) -> Value {
    let (ram, cpus) = hardware();
    let fits: Vec<&str> = models::recommend(ram, MOBILE).iter().map(|m| m.id).collect();
    let catalog: Vec<Value> = models::CATALOG
        .iter()
        .map(|m| {
            let mut v = serde_json::to_value(m).unwrap_or_default();
            v["need"] = json!(models::need_gb(m));
            v
        })
        .collect();
    let tree: Vec<Value> = orion_core::sandbox::DIRS
        .iter()
        .map(|d| json!({"dir": d, "files": app.sb.list(d).unwrap_or_default()}))
        .collect();
    json!({
        "settings": app.settings(), "access": app.access(), "mobile": MOBILE,
        "ram": ram, "budget": models::budget_gb(ram, MOBILE), "cpus": cpus,
        "catalog": catalog, "fits": fits, "installed": app.installed(),
        "root": app.sb.root().display().to_string(), "tree": tree,
        "custom": more::custom(&app),
        "vision": app.installed().into_iter().filter(|i| app.projector(i).is_some()).collect::<Vec<_>>(),
        "id": app.me().map(|m| m.id()).unwrap_or_default(),
        "people": app.me().map(|m| m.people()).unwrap_or_default(),
    })
}

#[tauri::command]
fn save_settings(app: S<'_>, patch: Value) -> Res<()> {
    let mut all = serde_json::to_value(app.settings()).map_err(err)?;
    for (k, v) in patch.as_object().ok_or("bad settings")? {
        // access has its own command; a settings write can never grant it
        if k != "always" {
            all[k] = v.clone();
        }
    }
    let next: Settings = serde_json::from_value(all).map_err(err)?;
    if !next.internet {
        app.cancel.store(true, Ordering::Relaxed);
    }
    app.update(|s| {
        let always = s.always;
        *s = next;
        s.always = always;
        s.username = s.username.chars().take(32).collect();
    })?;
    Ok(())
}

// ---------- local account ----------

/// Files the UI and terminal may never read, whatever the path looks like.
fn secret(p: &std::path::Path) -> bool {
    p.file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| ["cli.json", auth::FILE, identity::KEY_FILE, identity::PEOPLE_FILE].iter().any(|s| n.eq_ignore_ascii_case(s)))
}

fn open_session(app: &App) -> Res<()> {
    let me = Identity::load_or_create(&app.sb).map_err(err)?;
    *app.identity.lock().unwrap() = Some(Arc::new(me));
    app.signed_in.store(true, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
fn auth_state(app: S<'_>) -> Value {
    json!({
        "registered": auth::registered(&app.sb),
        "signedIn": app.signed_in.load(Ordering::SeqCst),
        "theme": app.settings().theme,
    })
}

#[tauri::command]
async fn register(app: S<'_>, username: String, password: String) -> Res<()> {
    if auth::registered(&app.sb) {
        return Err("An account already exists on this device.".into());
    }
    // a new account never inherits an old ID or old contacts
    Identity::reset(&app.sb).map_err(err)?;
    let sb = app.sb.clone();
    let name = tokio::task::spawn_blocking(move || auth::register(&sb, &username, &password))
        .await
        .map_err(err)?
        .map_err(err)?;
    app.update(|s| s.username = name)?;
    auth::set_signed_out(&app.sb, false).map_err(err)?;
    open_session(&app)?;
    Ok(())
}

#[tauri::command]
async fn login(app: S<'_>, username: String, password: String) -> Res<()> {
    let sb = app.sb.clone();
    let r = tokio::task::spawn_blocking(move || auth::login(&sb, &username, &password))
        .await
        .map_err(err)?;
    if let Err(e) = r {
        // slows down guessing at the keyboard
        tokio::time::sleep(Duration::from_millis(1200)).await;
        return Err(err(e));
    }
    auth::set_signed_out(&app.sb, false).map_err(err)?;
    open_session(&app)?;
    Ok(())
}

#[tauri::command]
async fn logout(handle: AppHandle, app: S<'_>) -> Res<()> {
    auth::set_signed_out(&app.sb, true).map_err(err)?;
    app.signed_in.store(false, Ordering::SeqCst);
    app.identity.lock().unwrap().take();
    app.hosting.lock().await.take();
    if let Some(t) = app.watching.lock().unwrap().take() {
        t.abort();
    }
    app.cancel.store(true, Ordering::Relaxed);
    app.history.lock().unwrap().clear();
    app.session.lock().unwrap().clear();
    more::stop_all(&handle, &app);
    *app.temp_until.lock().unwrap() = None;
    if let Some(mut c) = app.tts.lock().unwrap().take() {
        let _ = c.kill();
        let _ = c.wait();
    }
    Ok(())
}

// ---------- access grant and terminal ----------

fn stop_cli(app: &App) {
    if let Some(t) = app.cli.lock().unwrap().take() {
        t.abort();
    }
    if let Ok(p) = app.sb.resolve("cli.json") {
        let _ = std::fs::remove_file(p);
    }
}

async fn start_cli(handle: AppHandle) -> Res<()> {
    let app = handle.state::<Arc<App>>().inner().clone();
    stop_cli(&app);
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.map_err(err)?;
    let port = listener.local_addr().map_err(err)?.port();
    let token = orion_core::token();
    let path = app.sb.resolve("cli.json").map_err(err)?;
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    let mut f = opts.open(path).map_err(err)?;
    std::io::Write::write_all(&mut f, json!({"port": port, "token": token}).to_string().as_bytes()).map_err(err)?;
    let task = tokio::spawn(async move {
        while let Ok((s, _)) = listener.accept().await {
            let (handle, token) = (handle.clone(), token.clone());
            tokio::spawn(async move {
                let (r, mut w) = s.into_split();
                let mut line = String::new();
                if tokio::io::BufReader::new(r.take(8192)).read_line(&mut line).await.is_err() {
                    return;
                }
                let req: Value = serde_json::from_str(&line).unwrap_or_default();
                let out = if req["token"].as_str() != Some(token.as_str()) {
                    "denied".to_string()
                } else {
                    let app = handle.state::<Arc<App>>().inner().clone();
                    exec(&handle, &app, req["cmd"].as_str().unwrap_or("help")).await
                };
                let _ = w.write_all(out.as_bytes()).await;
            });
        }
    });
    *app.cli.lock().unwrap() = Some(task);
    Ok(())
}

async fn apply_access(handle: &AppHandle, app: &Arc<App>, grant: &str) -> Res<&'static str> {
    app.update(|s| s.always = grant == "always")?;
    let until = (grant == "temp").then(|| Instant::now() + Duration::from_secs(15 * 60));
    *app.temp_until.lock().unwrap() = until;
    if app.access().is_empty() {
        stop_cli(app);
    } else if !MOBILE {
        start_cli(handle.clone()).await?;
    }
    if let Some(until) = until {
        let (handle, app) = (handle.clone(), app.clone());
        tokio::spawn(async move {
            tokio::time::sleep_until(until.into()).await;
            if *app.temp_until.lock().unwrap() == Some(until) {
                stop_cli(&app);
                let _ = handle.emit("access", "");
            }
        });
    }
    let now = app.access();
    let _ = handle.emit("access", now);
    Ok(now)
}

#[tauri::command]
async fn set_access(handle: AppHandle, app: S<'_>, grant: String) -> Res<&'static str> {
    apply_access(&handle, &app.inner().clone(), &grant).await
}

const HELP: &str = "ask <text> | open ai|stream|remote|chat|play|models|settings\n\
ls [folder] | cat <file> | models | use <model-id>\n\
theme wo|bo|wg|bg | name <new name> | status | revoke";

async fn exec(handle: &AppHandle, app: &Arc<App>, line: &str) -> String {
    if !app.signed_in.load(Ordering::SeqCst) {
        return "locked: sign in to Orion first".into();
    }
    if app.access().is_empty() {
        return "denied: grant access first".into();
    }
    let line = line.trim();
    let line = line.strip_prefix("orion ").unwrap_or(line);
    let (cmd, x) = line.split_once(' ').unwrap_or((line, ""));
    let x = x.trim();
    let rel = x.strip_prefix("Orion/").unwrap_or(if x == "Orion" { "" } else { x });
    match cmd {
        "help" => HELP.into(),
        "ask" if !x.is_empty() => app.answer(None, x.into(), false, None).await.unwrap_or_else(|e| e),
        "open" => {
            let _ = handle.emit("ui", json!({"open": x}));
            format!("opening {x}")
        }
        "ls" => app.sb.list(rel).map(|v| if v.is_empty() { "(empty)".into() } else { v.join("\n") }).unwrap_or_else(err),
        "cat" => match app.sb.resolve(rel) {
            Err(e) => err(e),
            Ok(p) => {
                let text = [".json", ".txt", ".md", ".html"].iter().any(|e| rel.ends_with(e)) && !secret(&p);
                match std::fs::metadata(&p) {
                    Ok(m) if text && m.is_file() && m.len() < 20_000 => std::fs::read_to_string(p).unwrap_or_else(err),
                    _ => "no readable file there".into(),
                }
            }
        },
        "models" => {
            let v = app.installed();
            if v.is_empty() { "none installed".into() } else { v.join("\n") }
        }
        "use" if app.installed().iter().any(|i| i == x) => {
            let _ = app.update(|s| s.active = Some(x.into()));
            let _ = handle.emit("ui", json!({"refresh": true}));
            format!("using {x}")
        }
        "theme" if ["wo", "bo", "wg", "bg"].contains(&x) => {
            let _ = app.update(|s| s.theme = x.into());
            let _ = handle.emit("ui", json!({"theme": x}));
            format!("theme: {x}")
        }
        "name" if !x.is_empty() => {
            let n: String = x.chars().take(32).collect();
            let _ = app.update(|s| s.username = n.clone());
            let _ = handle.emit("ui", json!({"name": n}));
            "name set".into()
        }
        "status" => {
            let h = app.hosting.lock().await;
            format!("user={} access={} hosting={}", app.settings().username, app.access(), h.is_some())
        }
        "revoke" => {
            // done inline: going through apply_access would make this future recursive
            let r = app.update(|s| s.always = false);
            *app.temp_until.lock().unwrap() = None;
            stop_cli(app);
            let _ = handle.emit("access", "");
            r.map(|_| "access revoked".to_string()).unwrap_or_else(|e| e)
        }
        _ => "unknown command, try help".into(),
    }
}

#[tauri::command]
async fn term(handle: AppHandle, app: S<'_>, line: String) -> Res<String> {
    Ok(exec(&handle, &app.inner().clone(), &line).await)
}

// ---------- AI and models ----------

#[tauri::command]
async fn ask(handle: AppHandle, app: S<'_>, text: String, image: Option<String>, keep: Option<bool>) -> Res<String> {
    let image = image.map(|i| base64::engine::general_purpose::STANDARD.decode(i).map_err(err)).transpose()?;
    // `keep: false` is for one-off questions, such as explaining board data
    let keep = keep.unwrap_or(true);
    app.answer(keep.then_some(handle), text.chars().take(4000).collect(), keep, image).await
}

#[tauri::command]
async fn download_model(handle: AppHandle, app: S<'_>, id: String) -> Res<()> {
    if !app.settings().internet {
        return Err("Internet is off. Turn it on in Settings.".into());
    }
    if app.downloading.swap(true, Ordering::SeqCst) {
        return Err("Another download is running.".into());
    }
    app.cancel.store(false, Ordering::Relaxed);
    let r = models::download(&app.sb, &id, &app.cancel, |have, total| {
        let _ = handle.emit("download", json!({"id": id, "have": have, "total": total}));
    })
    .await;
    app.downloading.store(false, Ordering::SeqCst);
    r.map_err(err)?;
    if app.settings().active.is_none() {
        app.update(|s| s.active = Some(id))?;
    }
    Ok(())
}

#[tauri::command]
fn cancel_download(app: S<'_>) {
    app.cancel.store(true, Ordering::Relaxed);
}

#[tauri::command]
fn delete_model(app: S<'_>, id: String) -> Res<()> {
    std::fs::remove_file(app.model_path(&id)?).map_err(err)?;
    if let Some(p) = app.projector(&id) {
        std::fs::remove_file(p).map_err(err)?;
    }
    app.update(|s| {
        if s.active.as_deref() == Some(id.as_str()) {
            s.active = None;
        }
    })?;
    Ok(())
}

// ---------- files in the Orion folder ----------

fn unpercent(s: &str) -> String {
    let b = s.as_bytes();
    let (mut out, mut i) = (Vec::new(), 0);
    while i < b.len() {
        let hex = (b[i] == b'%').then(|| s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())).flatten();
        match hex {
            Some(v) => {
                out.push(v);
                i += 3;
            }
            None => {
                out.push(b[i]);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn raw<'a>(req: &'a tauri::ipc::Request<'_>) -> Res<&'a [u8]> {
    match req.body() {
        InvokeBody::Raw(b) => Ok(b),
        _ => Err("expected file data".into()),
    }
}

fn header(req: &tauri::ipc::Request<'_>, k: &str) -> String {
    unpercent(req.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or(""))
}

/// Copy a file the user picked into one of the Orion folders.
#[tauri::command]
fn import_file(app: S<'_>, request: tauri::ipc::Request<'_>) -> Res<String> {
    let dir = header(&request, "x-dir");
    if !["chat", "music", "backgrounds", "captures"].contains(&dir.as_str()) {
        return Err("blocked folder".into());
    }
    let path = app.sb.new_file(&dir, &header(&request, "x-name")).map_err(err)?;
    std::fs::write(&path, raw(&request)?).map_err(err)?;
    Ok(format!("{dir}/{}", path.file_name().unwrap_or_default().to_string_lossy()))
}

#[tauri::command]
fn read_file(app: S<'_>, rel: String) -> Res<tauri::ipc::Response> {
    let p = app.sb.resolve(&rel).map_err(err)?;
    if secret(&p) {
        return Err("blocked".into());
    }
    if std::fs::metadata(&p).map_err(err)?.len() > 64 * 1024 * 1024 {
        return Err("file is too large to preview".into());
    }
    Ok(tauri::ipc::Response::new(std::fs::read(p).map_err(err)?))
}

// ---------- hotspot and Bluetooth ----------

/// The address other devices on the hotspot should type.
fn local_ip() -> String {
    let probe = std::net::UdpSocket::bind("0.0.0.0:0").and_then(|s| {
        // no packet is sent; this only asks the OS which interface it would use
        s.connect("10.255.255.255:9")?;
        s.local_addr()
    });
    probe.map(|a| a.ip().to_string()).unwrap_or_else(|_| "see Wi-Fi settings".into())
}

#[tauri::command]
async fn host_start(handle: AppHandle, app: S<'_>) -> Res<Value> {
    let mut slot = app.hosting.lock().await;
    if let Some(h) = slot.as_ref() {
        return Ok(h.info.clone());
    }
    let code = orion_core::pairing_code();
    let name = app.settings().username;
    let h2 = handle.clone();
    let events: net::EventFn = Arc::new(move |v| {
        let _ = h2.emit("net", v);
    });
    let (h3, a3) = (handle.clone(), app.inner().clone());
    let ask: net::AskFn = Arc::new(move |from, text| {
        let (h, a) = (h3.clone(), a3.clone());
        Box::pin(async move {
            let _ = h.emit("net", json!({"kind": "ask", "from": from, "text": text}));
            a.answer(None, text, false, None).await.map_err(anyhow::Error::msg)
        })
    });
    let cfg = Arc::new(net::HostConfig {
        name: name.clone(), code: code.clone(), link: orion_core::token(), port: Default::default(), sandbox: app.sb.clone(),
        ask, events, frames: app.frames.clone(), identity: app.me()?,
    });
    let host = net::host(cfg.clone(), net::PORT, Some(net::DISCOVERY_PORT)).await.map_err(err)?;

    let (ble, ble_status) = match radio::host(&handle, &name, cfg).await {
        Ok(t) => (Some(t), "on".to_string()),
        Err(e) => {
            eprintln!("Bluetooth host: {e}");
            (None, e)
        }
    };
    let info = json!({"code": code, "addr": format!("{}:{}", local_ip(), host.port), "port": host.port, "bluetooth": ble_status});
    *slot = Some(Hosting { _net: host, _ble: ble, info: info.clone() });
    Ok(info)
}

#[tauri::command]
async fn host_stop(app: S<'_>) -> Res<()> {
    app.hosting.lock().await.take();
    Ok(())
}

/// One JPEG from the streaming screen, sent to every viewer.
#[tauri::command]
fn push_frame(app: S<'_>, request: tauri::ipc::Request<'_>) -> Res<usize> {
    let data = raw(&request)?.to_vec();
    let _ = app.frames.send(Arc::new(("jpeg".into(), data)));
    Ok(app.frames.receiver_count())
}

#[tauri::command]
fn stats() -> Value {
    static SYS: std::sync::OnceLock<Mutex<sysinfo::System>> = std::sync::OnceLock::new();
    let mut s = SYS.get_or_init(|| Mutex::new(sysinfo::System::new())).lock().unwrap();
    s.refresh_cpu_usage();
    s.refresh_memory();
    json!({"cpu": s.global_cpu_usage(), "ram": s.used_memory() as f64 / s.total_memory().max(1) as f64 * 100.0})
}

#[tauri::command]
async fn discover() -> Res<Vec<(String, String)>> {
    net::discover().await.map_err(err)
}

/// One request over the chosen link. `target` is an address or a Bluetooth device.
async fn over(handle: &AppHandle, via: &str, target: &str, req: Value) -> Res<Value> {
    match via {
        "hot" => net::request(target, req).await.map_err(err),
        "bt" => radio::request(handle, target, req).await,
        _ => Err("unknown link".into()),
    }
}

/// Ask a device who it is over Bluetooth; it must prove it holds that identity.
async fn who(handle: &AppHandle, device: &str) -> Res<(String, String)> {
    let nonce = orion_core::token();
    let reply = radio::request(handle, device, json!({"op": "hello", "nonce": nonce})).await?;
    Identity::check_hello(&reply, &nonce).map_err(err)
}

/// Orion devices in Bluetooth range, by name and ID.
#[tauri::command]
async fn nearby(handle: AppHandle, app: S<'_>) -> Res<Vec<Value>> {
    let me = app.me()?;
    let mut list: Vec<Value> = Vec::new();
    for device in radio::scan(&handle).await?.into_iter().take(8) {
        match who(&handle, &device).await {
            Ok((id, name)) => {
                if id != me.id() && !list.iter().any(|p| p["id"] == id.as_str()) {
                    let status = me.status(&id, &name);
                    list.push(json!({"device": device, "id": id, "name": name, "status": status}));
                }
            }
            Err(e) => eprintln!("nearby {device}: {e}"),
        }
    }
    Ok(list)
}

/// The Bluetooth device that currently belongs to an ID.
#[tauri::command]
async fn bt_find(handle: AppHandle, id: String) -> Res<String> {
    for device in radio::scan(&handle).await?.into_iter().take(8) {
        if matches!(who(&handle, &device).await, Ok((found, _)) if found == id) {
            return Ok(device);
        }
    }
    Err("They are not in Bluetooth range, or not visible.".into())
}

/// A signed request over Bluetooth to one person.
async fn bt_signed(handle: &AppHandle, app: &App, device: &str, to: &str, op: &str) -> Res<Value> {
    let mut req = json!({"op": op, "from": app.settings().username});
    app.me()?.sign_request(&mut req, to);
    radio::request(handle, device, req).await
}

/// Ask to connect. Choosing someone is also accepting them on this side.
/// Returns "accepted" or "pending" (they still have to tap Accept).
#[tauri::command]
async fn bt_connect(handle: AppHandle, app: S<'_>, device: String, id: String, name: String) -> Res<String> {
    app.me()?.set_person(&id, Some(&name)).map_err(err)?;
    let reply = bt_signed(&handle, &app, &device, &id, "connect").await?;
    Ok(reply["status"].as_str().unwrap_or("pending").to_string())
}

/// For a file: learn the other device's Wi-Fi address over Bluetooth and find
/// the one that answers.
#[tauri::command]
async fn bt_link(handle: AppHandle, app: S<'_>, device: String, id: String) -> Res<Value> {
    let link = bt_signed(&handle, &app, &device, &id, "link").await?;
    let code = link["code"].as_str().unwrap_or("").to_string();
    for addr in link["addrs"].as_array().into_iter().flatten().filter_map(|a| a.as_str()).take(6) {
        let nonce = orion_core::token();
        let hello = json!({"op": "hello", "code": code, "nonce": nonce});
        let wait = Duration::from_secs(3);
        if let Ok(Ok(reply)) = tokio::time::timeout(wait, net::request(addr, hello)).await {
            if matches!(Identity::check_hello(&reply, &nonce), Ok((found, _)) if found == id) {
                return Ok(json!({"target": addr, "code": code}));
            }
        }
    }
    Err("Turn on a hotspot and join it from the other device, then send the file again.".into())
}

/// Ask another device who it is and have it prove it.
#[tauri::command]
async fn peer_hello(handle: AppHandle, app: S<'_>, via: String, target: String, code: String) -> Res<Value> {
    let nonce = orion_core::token();
    let reply = over(&handle, &via, &target, json!({"op": "hello", "code": code, "nonce": nonce})).await?;
    let (id, name) = Identity::check_hello(&reply, &nonce).map_err(err)?;
    let status = app.me()?.status(&id, &name);
    Ok(json!({"id": id, "name": name, "status": status}))
}

/// Accept a person (`name` set) or remove them.
#[tauri::command]
fn set_person(app: S<'_>, id: String, name: Option<String>) -> Res<()> {
    app.me()?.set_person(&id, name.as_deref()).map_err(err)
}

/// chat or ask, signed and addressed to one accepted person.
#[tauri::command]
async fn send(handle: AppHandle, app: S<'_>, via: String, target: String, code: String, to: String, op: String, text: String) -> Res<Value> {
    if !["chat", "ask", "app"].contains(&op.as_str()) {
        return Err("unknown request".into());
    }
    let me = app.me()?;
    if !me.accepted(&to) {
        return Err("Accept this person first.".into());
    }
    let reply = app.hosting.lock().await.as_ref().map(|h| json!({"port": h.info["port"], "code": h.info["code"]}));
    let mut req = json!({"op": op, "code": code, "from": app.settings().username, "text": text});
    // only a hotspot chat carries our own code, so the other side can answer
    if op != "ask" && via == "hot" {
        req["reply"] = json!(reply);
    }
    me.sign_request(&mut req, &to);
    over(&handle, &via, &target, req).await
}

#[tauri::command]
async fn send_file(app: S<'_>, addr: String, code: String, to: String, rel: String) -> Res<()> {
    let me = app.me()?;
    if !me.accepted(&to) || !rel.starts_with("chat/") {
        return Err("Accept this person first.".into());
    }
    let p = app.sb.resolve(&rel).map_err(err)?;
    net::send_file(&me, &to, &addr, &code, &app.settings().username, &p).await.map_err(err)
}

#[tauri::command]
fn watch_start(handle: AppHandle, app: S<'_>, addr: String, code: String) {
    let from = app.settings().username;
    let task = tauri::async_runtime::spawn(async move {
        let h = handle.clone();
        let end = net::watch(&addr, &code, &from, move |_, data| {
            let _ = h.emit("frame", base64::engine::general_purpose::STANDARD.encode(data));
        })
        .await;
        let _ = handle.emit("watch-end", end.err().map(err).unwrap_or_default());
    });
    if let Some(old) = app.watching.lock().unwrap().replace(task) {
        old.abort();
    }
}

#[tauri::command]
fn watch_stop(app: S<'_>) {
    if let Some(t) = app.watching.lock().unwrap().take() {
        t.abort();
    }
}

// ---------- speech output fallback ----------

/// Used when the web view has no speech synthesis (common on Linux).
#[tauri::command]
fn speak(app: S<'_>, text: String) -> Res<()> {
    let mut slot = app.tts.lock().unwrap();
    if let Some(mut c) = slot.take() {
        let _ = c.kill();
        let _ = c.wait();
    }
    let text: String = text.chars().take(1500).collect();
    if text.is_empty() {
        return Ok(());
    }
    if MOBILE {
        return Err("no speech engine".into());
    }
    let mut cmd;
    if cfg!(target_os = "windows") {
        cmd = std::process::Command::new("powershell");
        cmd.args(["-NoProfile", "-Command", "Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak($env:ORION_SAY)"])
            .env("ORION_SAY", &text);
    } else {
        cmd = std::process::Command::new(if cfg!(target_os = "macos") { "say" } else { "spd-say" });
        if !cfg!(target_os = "macos") {
            cmd.arg("-w");
        }
        cmd.arg("--").arg(&text);
    }
    *slot = Some(cmd.spawn().map_err(|_| "no speech engine found (on Linux install speech-dispatcher)")?);
    Ok(())
}

// ---------- start-up ----------

fn orion_dir(app: &tauri::App) -> tauri::Result<std::path::PathBuf> {
    let p = app.path();
    let base = if cfg!(target_os = "android") {
        p.app_data_dir()?
    } else if cfg!(target_os = "ios") {
        p.document_dir()?
    } else {
        p.home_dir()?
    };
    Ok(match std::env::var_os("ORION_DIR") {
        Some(d) => d.into(),
        None => base.join("Orion"),
    })
}

/// WebKitGTK refuses camera and microphone unless the app answers the request.
#[cfg(target_os = "linux")]
fn allow_media(window: &tauri::WebviewWindow, app: Arc<App>) {
    use webkit2gtk::glib::prelude::Cast;
    use webkit2gtk::{PermissionRequestExt, SettingsExt, UserMediaPermissionRequest, WebViewExt};
    let _ = window.with_webview(move |w| {
        let view = w.inner();
        if let Some(s) = WebViewExt::settings(&view) {
            s.set_enable_media_stream(true);
            s.set_media_playback_requires_user_gesture(false);
        }
        view.connect_permission_request(move |_, req| {
            if req.downcast_ref::<UserMediaPermissionRequest>().is_some() && !app.access().is_empty() {
                req.allow();
            } else {
                req.deny();
            }
            true
        });
    });
}

fn tray(handle: &AppHandle) -> tauri::Result<()> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        use tauri::menu::{Menu, MenuItem};
        let show = MenuItem::with_id(handle, "show", "Show Orion", true, None::<&str>)?;
        let quit = MenuItem::with_id(handle, "quit", "Quit", true, None::<&str>)?;
        let menu = Menu::with_items(handle, &[&show, &quit])?;
        let mut t = tauri::tray::TrayIconBuilder::new().menu(&menu).tooltip("Orion").on_menu_event(|app, e| {
            if e.id() == "quit" {
                stop_cli(app.state::<Arc<App>>().inner());
                app.exit(0);
            } else if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        });
        if let Some(i) = handle.default_window_icon() {
            t = t.icon(i.clone());
        }
        t.build(handle)?;
    }
    let _ = handle;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_notification::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_orion_ble::init());
    builder
        .setup(|app| {
            let sb = Sandbox::open(orion_dir(app)?)?;
            let settings: Settings = std::fs::read(sb.resolve("settings.json")?)
                .ok()
                .and_then(|b| serde_json::from_slice(&b).ok())
                .unwrap_or_default();
            let always = settings.always;
            let state = Arc::new(App {
                sb,
                engine: Engine::default(),
                settings: Mutex::new(settings),
                history: Default::default(),
                temp_until: Default::default(),
                cli: Default::default(),
                hosting: Default::default(),
                frames: tokio::sync::broadcast::channel(2).0,
                watching: Default::default(),
                cancel: Default::default(),
                downloading: Default::default(),
                tts: Default::default(),
                tray: Default::default(),
                signed_in: Default::default(),
                identity: Default::default(),
                session: Default::default(),
                boards: Default::default(),
                cams: Default::default(),
            });
            app.manage(state.clone());
            stop_cli(&state);
            if auth::stays_signed_in(&state.sb) {
                if let Err(e) = open_session(&state) {
                    eprintln!("stay signed in: {e}");
                }
            }
            #[cfg(target_os = "linux")]
            if let Some(w) = app.get_webview_window("main") {
                allow_media(&w, state.clone());
            }
            match tray(app.handle()) {
                Ok(()) => state.tray.store(!MOBILE, Ordering::Relaxed),
                Err(e) => eprintln!("no system tray: {e}"),
            }
            if always && !MOBILE {
                let h = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = start_cli(h).await {
                        eprintln!("terminal access: {e}");
                    }
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // with 24/7 access, closing the window keeps Orion running in the tray
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let app = window.state::<Arc<App>>();
                if app.access() == "always" && app.tray.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    stop_cli(app.inner());
                }
            }
        })
        .invoke_handler({
            let handler: Box<dyn Fn(tauri::ipc::Invoke) -> bool + Send + Sync> = Box::new(tauri::generate_handler![
            state, save_settings, set_access, term, ask, download_model, cancel_download, delete_model,
            import_file, read_file, host_start, host_stop, push_frame, stats, discover, send, send_file,
            watch_start, watch_stop, nearby, bt_find, bt_connect, bt_link, peer_hello, set_person, speak, auth_state, register, login, logout,
            more::model_chunk, more::ai_chats, more::ai_open, more::ai_delete, more::projects, more::project_load, more::project_save,
            more::project_delete, more::data_load, more::data_save, more::notify, more::notify_at, more::orient, more::cam_start, more::cam_stop, more::board_scan,
            more::board_open, more::board_close
        ]);
            move |invoke| {
                let open = ["auth_state", "register", "login"].contains(&invoke.message.command());
                let signed_in = invoke.message.webview_ref().state::<Arc<App>>().signed_in.load(Ordering::SeqCst);
                if !open && !signed_in {
                    invoke.resolver.reject("Sign in first.");
                    return true;
                }
                handler(invoke)
            }
        })
        .run(tauri::generate_context!())
        .expect("Orion failed to start");
}
