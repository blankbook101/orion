//! Android Bluetooth LE radio. All protocol logic lives in `orion-core`; this
//! only moves lines of text. The Kotlin side is in `android/`.
#![cfg(target_os = "android")]

use serde_json::Value;
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    AppHandle, Manager, Wry,
};

struct Radio(PluginHandle<Wry>);

pub fn init() -> TauriPlugin<Wry> {
    Builder::new("orion-ble")
        .setup(|app, api| {
            let handle = api.register_android_plugin("app.orion.ble", "BlePlugin")?;
            app.manage(Radio(handle));
            Ok(())
        })
        .build()
}

/// Run one Kotlin command and wait for it. Never call this on the main thread.
pub fn call(app: &AppHandle, command: &str, args: Value) -> Result<Value, String> {
    app.state::<Radio>().0.run_mobile_plugin::<Value>(command, args).map_err(|e| e.to_string())
}
