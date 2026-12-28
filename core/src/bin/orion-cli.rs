//! `orion-cli <command>` talks to the running app over localhost.
//! It works only while you have granted access inside the app.
use std::io::{Read, Write};

fn main() -> anyhow::Result<()> {
    let cmd = std::env::args().skip(1).collect::<Vec<_>>().join(" ");
    let dir = std::env::var_os("ORION_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join("Orion"));
    let file = std::fs::read_to_string(dir.join("cli.json"))
        .map_err(|_| anyhow::anyhow!("Orion is not running, or access is not granted"))?;
    let v: serde_json::Value = serde_json::from_str(&file)?;
    let mut s = std::net::TcpStream::connect(("127.0.0.1", v["port"].as_u64().unwrap_or(0) as u16))?;
    let req = serde_json::json!({"token": v["token"], "cmd": if cmd.is_empty() { "help" } else { &cmd }});
    writeln!(s, "{req}")?;
    let mut out = String::new();
    s.read_to_string(&mut out)?;
    println!("{}", out.trim_end());
    Ok(())
}
