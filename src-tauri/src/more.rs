//! Commands for the 0.2 features: your own models, past chats, project folders,
//! boards, board video, saved app data and notifications.
use super::*;
use std::collections::HashMap;

pub type Tasks = Mutex<HashMap<String, tauri::async_runtime::JoinHandle<()>>>;

// ---------- your own models ----------

/// `file:<name>` ids are models the user added.
pub fn stem(id: &str) -> String {
    match id.strip_prefix("file:") {
        Some(name) => format!("user-{}", clean(name)),
        None => id.to_string(),
    }
}

/// A plain file name: no paths, nothing odd.
fn clean(name: &str) -> String {
    let n: String = name.chars().filter(|c| c.is_alphanumeric() || " -_.".contains(*c)).take(48).collect();
    n.trim().trim_matches('.').to_string()
}

pub fn custom(app: &App) -> Vec<Value> {
    app.sb
        .list("models")
        .unwrap_or_default()
        .into_iter()
        .filter_map(|f| {
            let name = f.strip_prefix("user-")?.strip_suffix(".gguf")?;
            if name.ends_with(".mmproj") {
                return None;
            }
            let path = app.sb.resolve(&format!("models/{f}")).ok()?;
            let gb = std::fs::metadata(path).ok()?.len() as f64 / 1e9;
            Some(json!({"id": format!("file:{name}"), "name": name, "gb": gb}))
        })
        .collect()
}

/// Large files arrive in pieces, so a phone never holds a whole model in memory.
#[tauri::command]
pub fn model_chunk(app: S<'_>, request: tauri::ipc::Request<'_>) -> Res<String> {
    let name = clean(header(&request, "x-name").trim_end_matches(".gguf"));
    if name.is_empty() {
        return Err("The file needs a name.".into());
    }
    let projector = header(&request, "x-kind") == "mmproj";
    let file = if projector { format!("user-{name}.mmproj.gguf") } else { format!("user-{name}.gguf") };
    let offset: u64 = header(&request, "x-offset").parse().map_err(err)?;
    let total: u64 = header(&request, "x-total").parse().map_err(err)?;
    let data = raw(&request)?;
    if offset == 0 && !data.starts_with(b"GGUF") {
        return Err("That is not a GGUF file.".into());
    }
    let part = app.sb.resolve(&format!("models/{file}.part")).map_err(err)?;
    let have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    if offset != 0 && have != offset {
        return Err("The copy was interrupted. Add the file again.".into());
    }
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(offset != 0)
        .truncate(offset == 0)
        .open(&part)
        .map_err(err)?;
    std::io::Write::write_all(&mut f, data).map_err(|e| format!("Could not save (storage full?): {e}"))?;
    if offset + data.len() as u64 >= total {
        std::fs::rename(part, app.sb.resolve(&format!("models/{file}")).map_err(err)?).map_err(err)?;
    }
    Ok(format!("file:{name}"))
}

// ---------- past chats with the AI ----------

const CHATS: &str = "ai_history.json";

#[derive(Serialize, Deserialize, Clone)]
pub struct Chat {
    id: String,
    title: String,
    turns: Vec<(String, String)>,
}

fn chats(app: &App) -> Vec<Chat> {
    let p = app.sb.resolve(CHATS).ok();
    p.and_then(|p| std::fs::read(p).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write_chats(app: &App, list: &[Chat]) {
    if let Ok(p) = app.sb.resolve(CHATS) {
        let _ = std::fs::write(p, serde_json::to_vec(list).unwrap_or_default());
    }
}

/// Keep the current conversation, newest first.
pub fn remember(app: &App, question: &str, answer: &str) {
    let mut history = app.history.lock().unwrap();
    history.push(("user".into(), question.into()));
    history.push(("assistant".into(), answer.into()));
    let mut id = app.session.lock().unwrap();
    if id.is_empty() {
        *id = orion_core::token();
    }
    let mut list = chats(app);
    list.retain(|c| c.id != *id);
    let title = history[0].1.chars().take(40).collect();
    list.insert(0, Chat { id: id.clone(), title, turns: history.clone() });
    list.truncate(50);
    write_chats(app, &list);
}

#[tauri::command]
pub fn ai_chats(app: S<'_>) -> Vec<Value> {
    chats(&app).iter().map(|c| json!({"id": c.id, "title": c.title})).collect()
}

/// Open a past chat, or a new one with an empty id.
#[tauri::command]
pub fn ai_open(app: S<'_>, id: String) -> Vec<(String, String)> {
    let turns = chats(&app).into_iter().find(|c| c.id == id).map(|c| c.turns).unwrap_or_default();
    *app.session.lock().unwrap() = if turns.is_empty() { String::new() } else { id };
    *app.history.lock().unwrap() = turns.clone();
    turns
}

#[tauri::command]
pub fn ai_delete(app: S<'_>, id: String) {
    let mut list = chats(&app);
    list.retain(|c| c.id != id);
    write_chats(&app, &list);
    if *app.session.lock().unwrap() == id {
        app.session.lock().unwrap().clear();
        app.history.lock().unwrap().clear();
    }
}

// ---------- project folders ----------

fn project_file(app: &App, name: &str) -> Res<std::path::PathBuf> {
    let name = clean(name);
    if name.is_empty() {
        return Err("Give the project a name.".into());
    }
    app.sb.resolve(&format!("projects/{name}.json")).map_err(err)
}

#[tauri::command]
pub fn projects(app: S<'_>) -> Vec<String> {
    let list = app.sb.list("projects").unwrap_or_default();
    list.iter().filter_map(|f| f.strip_suffix(".json").map(str::to_string)).collect()
}

#[tauri::command]
pub fn project_load(app: S<'_>, name: String) -> Res<String> {
    std::fs::read_to_string(project_file(&app, &name)?).map_err(err)
}

#[tauri::command]
pub fn project_save(app: S<'_>, name: String, data: String) -> Res<()> {
    if data.len() > 4_000_000 {
        return Err("Project data is too large.".into());
    }
    std::fs::write(project_file(&app, &name)?, data).map_err(err)
}

#[tauri::command]
pub fn project_delete(app: S<'_>, name: String) -> Res<()> {
    std::fs::remove_file(project_file(&app, &name)?).map_err(err)
}

// ---------- small app data: avatars, scores, a paused game ----------

#[tauri::command]
pub fn data_load(app: S<'_>) -> Value {
    let p = app.sb.resolve("app.json").ok();
    p.and_then(|p| std::fs::read(p).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_else(|| json!({}))
}

#[tauri::command]
pub fn data_save(app: S<'_>, data: Value) -> Res<()> {
    let bytes = serde_json::to_vec(&data).map_err(err)?;
    if bytes.len() > 2_000_000 {
        return Err("too much data".into());
    }
    std::fs::write(app.sb.resolve("app.json").map_err(err)?, bytes).map_err(err)
}

#[tauri::command]
pub async fn notify(handle: AppHandle, title: String, body: String) -> Res<()> {
    use tauri_plugin_notification::{NotificationExt, PermissionState};
    let n = handle.notification();
    if n.permission_state().map_err(err)? != PermissionState::Granted {
        n.request_permission().map_err(err)?;
    }
    n.builder()
        .title(title.chars().take(64).collect::<String>())
        .body(body.chars().take(200).collect::<String>())
        .show()
        .map_err(err)
}

/// A reminder that arrives even if Orion is closed. Phones only: desktop has no scheduler.
#[tauri::command]
pub async fn notify_at(handle: AppHandle, title: String, body: String, in_ms: u64) -> Res<()> {
    #[cfg(mobile)]
    {
        use tauri_plugin_notification::{NotificationExt, PermissionState, Schedule};
        let n = handle.notification();
        if n.permission_state().map_err(err)? != PermissionState::Granted {
            n.request_permission().map_err(err)?;
        }
        let wait = std::time::Duration::from_millis(in_ms.clamp(60_000, 7 * 86_400_000));
        n.builder()
            .id(4771)
            .title(title.chars().take(64).collect::<String>())
            .body(body.chars().take(200).collect::<String>())
            .schedule(Schedule::At {
                date: time::OffsetDateTime::now_utc() + wait,
                repeating: false,
                allow_while_idle: true,
            })
            .show()
            .map_err(err)?;
    }
    #[cfg(not(mobile))]
    let _ = (handle, title, body, in_ms);
    Ok(())
}

/// Turn the phone's screen for a game. Does nothing elsewhere.
#[tauri::command]
pub async fn orient(handle: AppHandle, mode: String) -> Res<()> {
    #[cfg(target_os = "android")]
    tauri::async_runtime::spawn_blocking(move || {
        tauri_plugin_orion_ble::call(&handle, "orient", serde_json::json!({ "mode": mode }))
    })
    .await
    .map_err(err)?
    .map_err(err)?;
    #[cfg(not(target_os = "android"))]
    let _ = (handle, mode);
    Ok(())
}

// ---------- video from a board ----------

#[tauri::command]
pub fn cam_start(handle: AppHandle, app: S<'_>, url: String) -> Res<()> {
    orion_core::camera::local_url(&url).map_err(err)?;
    let mut cams = app.cams.lock().unwrap();
    if let Some(old) = cams.remove(&url) {
        old.abort();
    }
    let u = url.clone();
    let task = tauri::async_runtime::spawn(async move {
        let (h, shown) = (handle.clone(), u.clone());
        let end = orion_core::camera::watch(&u, move |jpeg| {
            let jpeg = base64::engine::general_purpose::STANDARD.encode(jpeg);
            let _ = h.emit("cam", json!({"url": shown, "jpeg": jpeg}));
        })
        .await;
        let why = end.err().map(|e| e.to_string()).unwrap_or_default();
        let _ = handle.emit("cam", json!({"url": u, "ended": why}));
    });
    cams.insert(url, task);
    Ok(())
}

#[tauri::command]
pub fn cam_stop(app: S<'_>, url: String) {
    if let Some(t) = app.cams.lock().unwrap().remove(&url) {
        t.abort();
    }
}

pub fn stop_all(handle: &AppHandle, app: &App) {
    app.cams.lock().unwrap().drain().for_each(|(_, t)| t.abort());
    radio::boards::stop_all(handle, app);
}

// ---------- boards ----------

#[tauri::command]
pub async fn board_scan(handle: AppHandle) -> Res<Vec<Value>> {
    radio::boards::scan(&handle).await
}

#[tauri::command]
pub async fn board_open(handle: AppHandle, app: S<'_>, id: String) -> Res<()> {
    radio::boards::open(&handle, &app, id).await
}

#[tauri::command]
pub async fn board_close(handle: AppHandle, app: S<'_>, id: String) -> Res<()> {
    radio::boards::close(&handle, &app, id).await
}
