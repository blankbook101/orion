//! One face for Bluetooth on every platform: desktop uses `orion_core::ble`,
//! Android uses the `ble-android` plugin, iOS has none yet.
use orion_core::net::HostConfig;
use serde_json::Value;
use std::sync::Arc;
use tauri::AppHandle;

#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod imp {
    use super::*;
    use orion_core::ble;

    /// Visible while this is alive.
    pub struct Visible(tokio::task::JoinHandle<()>);
    impl Drop for Visible {
        fn drop(&mut self) {
            self.0.abort();
        }
    }

    pub async fn host(_: &AppHandle, name: &str, cfg: Arc<HostConfig>) -> Result<Visible, String> {
        ble::host(format!("Orion-{name}"), cfg).await.map(Visible).map_err(|e| e.to_string())
    }

    pub async fn scan(_: &AppHandle) -> Result<Vec<String>, String> {
        ble::scan().await.map_err(|e| e.to_string())
    }

    pub async fn request(_: &AppHandle, device: &str, req: Value) -> Result<Value, String> {
        ble::request(device, req).await.map_err(|e| e.to_string())
    }
}

#[cfg(target_os = "android")]
mod imp {
    use super::*;
    use orion_core::net::{bluetooth_line, bluetooth_reply, bluetooth_request};
    use serde_json::json;
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::Mutex;
    use tauri_plugin_orion_ble::call;

    // start and stop take turns, so a late stop cannot switch off a newer start
    static TURN: Mutex<()> = Mutex::new(());
    static GENERATION: AtomicU64 = AtomicU64::new(0);

    pub struct Visible {
        app: AppHandle,
        alive: Arc<AtomicBool>,
        generation: u64,
    }

    impl Drop for Visible {
        fn drop(&mut self) {
            self.alive.store(false, Ordering::SeqCst);
            let (app, mine) = (self.app.clone(), self.generation);
            std::thread::spawn(move || {
                let _turn = TURN.lock().unwrap();
                if GENERATION.load(Ordering::SeqCst) == mine {
                    let _ = call(&app, "stop", json!({}));
                }
            });
        }
    }

    /// Plugin calls wait for Android, so they run off the async threads.
    async fn run(app: &AppHandle, command: &'static str, args: Value) -> Result<Value, String> {
        let app = app.clone();
        tokio::task::spawn_blocking(move || call(&app, command, args)).await.map_err(|e| e.to_string())?
    }

    pub async fn host(app: &AppHandle, _: &str, cfg: Arc<HostConfig>) -> Result<Visible, String> {
        run(app, "prepare", json!({})).await?;
        let generation = {
            let app = app.clone();
            tokio::task::spawn_blocking(move || {
                let _turn = TURN.lock().unwrap();
                let mine = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
                call(&app, "start", json!({})).map(|_| mine)
            })
            .await
            .map_err(|e| e.to_string())??
        };
        let alive = Arc::new(AtomicBool::new(true));
        let (app2, alive2, runtime) = (app.clone(), alive.clone(), tokio::runtime::Handle::current());
        std::thread::spawn(move || {
            while alive2.load(Ordering::SeqCst) {
                let Ok(got) = call(&app2, "next", json!({})) else { break };
                let (Some(client), Some(line)) = (got["client"].as_str(), got["line"].as_str()) else { continue };
                if !alive2.load(Ordering::SeqCst) {
                    break;
                }
                let reply = runtime.block_on(bluetooth_line(&cfg, line.as_bytes()));
                let _ = call(&app2, "reply", json!({"client": client, "line": reply}));
            }
        });
        Ok(Visible { app: app.clone(), alive, generation })
    }

    pub async fn scan(app: &AppHandle) -> Result<Vec<String>, String> {
        run(app, "prepare", json!({})).await?;
        let got = run(app, "scan", json!({})).await?;
        serde_json::from_value(got["devices"].clone()).map_err(|e| e.to_string())
    }

    pub async fn request(app: &AppHandle, device: &str, req: Value) -> Result<Value, String> {
        let (line, rid) = bluetooth_request(req);
        let got = run(app, "exchange", json!({"device": device, "line": line})).await?;
        let reply = got["line"].as_str().unwrap_or("");
        bluetooth_reply(reply.as_bytes(), &rid).ok_or("Bad reply over Bluetooth")?.map_err(|e| e.to_string())
    }
}

#[cfg(target_os = "ios")]
mod imp {
    use super::*;
    const NONE: &str = "Bluetooth is not available on iPhone in this build. Connect by address instead.";

    pub struct Visible;
    pub async fn host(_: &AppHandle, _: &str, _: Arc<HostConfig>) -> Result<Visible, String> {
        Err(NONE.into())
    }
    pub async fn scan(_: &AppHandle) -> Result<Vec<String>, String> {
        Err(NONE.into())
    }
    pub async fn request(_: &AppHandle, _: &str, _: Value) -> Result<Value, String> {
        Err(NONE.into())
    }
}

pub use imp::*;

/// Project boards. Events: "board" {id, line} and "board-state" {id, on, why}.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub mod boards {
    use super::*;
    use crate::{App, Res};
    use orion_core::boards;
    use serde_json::json;
    use tauri::Emitter;

    pub async fn scan(_: &AppHandle) -> Res<Vec<Value>> {
        let found = boards::scan().await.map_err(|e| e.to_string())?;
        Ok(found.into_iter().map(|(id, name, link)| json!({"id": id, "name": name, "link": link})).collect())
    }

    pub async fn open(handle: &AppHandle, app: &App, id: String) -> Res<()> {
        let mut open = app.boards.lock().unwrap();
        if let Some(old) = open.remove(&id) {
            old.abort();
        }
        let (h, key) = (handle.clone(), id.clone());
        let task = tauri::async_runtime::spawn(async move {
            let (h1, k1, h2, k2) = (h.clone(), key.clone(), h.clone(), key.clone());
            let end = boards::run(
                &key,
                move |line| {
                    let _ = h1.emit("board", json!({"id": k1, "line": line}));
                },
                move || {
                    let _ = h2.emit("board-state", json!({"id": k2, "on": true}));
                },
            )
            .await;
            let why = end.err().map(|e| e.to_string()).unwrap_or_default();
            let _ = h.emit("board-state", json!({"id": key, "on": false, "why": why}));
        });
        open.insert(id, task);
        Ok(())
    }

    pub async fn close(_: &AppHandle, app: &App, id: String) -> Res<()> {
        if let Some(t) = app.boards.lock().unwrap().remove(&id) {
            t.abort();
        }
        Ok(())
    }

    pub fn stop_all(_: &AppHandle, app: &App) {
        app.boards.lock().unwrap().drain().for_each(|(_, t)| t.abort());
    }
}

#[cfg(target_os = "android")]
pub mod boards {
    use super::*;
    use crate::{App, Res};
    use serde_json::json;
    use std::sync::atomic::{AtomicBool, Ordering};
    use tauri::Emitter;
    use tauri_plugin_orion_ble::call;

    static READING: AtomicBool = AtomicBool::new(false);

    async fn run(app: &AppHandle, command: &'static str, args: Value) -> Res<Value> {
        let app = app.clone();
        tokio::task::spawn_blocking(move || call(&app, command, args)).await.map_err(|e| e.to_string())?
    }

    /// One thread forwards everything the plugin hears.
    fn reader(app: &AppHandle) {
        if READING.swap(true, Ordering::SeqCst) {
            return;
        }
        let app = app.clone();
        std::thread::spawn(move || {
            while let Ok(got) = call(&app, "boardNext", json!({})) {
                if got["line"].is_string() {
                    let _ = app.emit("board", got);
                } else if got["on"].is_boolean() {
                    let _ = app.emit("board-state", got);
                }
            }
            READING.store(false, Ordering::SeqCst);
        });
    }

    pub async fn scan(app: &AppHandle) -> Res<Vec<Value>> {
        run(app, "prepare", json!({})).await?;
        let got = run(app, "boardScan", json!({})).await?;
        Ok(got["devices"].as_array().cloned().unwrap_or_default())
    }

    pub async fn open(app: &AppHandle, _: &App, id: String) -> Res<()> {
        run(app, "prepare", json!({})).await?;
        reader(app);
        run(app, "boardOpen", json!({"device": id})).await.map(|_| ())
    }

    pub async fn close(app: &AppHandle, _: &App, id: String) -> Res<()> {
        run(app, "boardClose", json!({"device": id})).await.map(|_| ())
    }

    pub fn stop_all(app: &AppHandle, _: &App) {
        let app = app.clone();
        std::thread::spawn(move || {
            let _ = call(&app, "boardClose", json!({"device": ""}));
        });
    }
}

#[cfg(target_os = "ios")]
pub mod boards {
    use super::*;
    use crate::{App, Res};
    const NONE: &str = "Boards over Bluetooth are not available on iPhone in this build.";
    pub async fn scan(_: &AppHandle) -> Res<Vec<Value>> {
        Err(NONE.into())
    }
    pub async fn open(_: &AppHandle, _: &App, _: String) -> Res<()> {
        Err(NONE.into())
    }
    pub async fn close(_: &AppHandle, _: &App, _: String) -> Res<()> {
        Ok(())
    }
    pub fn stop_all(_: &AppHandle, _: &App) {}
}
