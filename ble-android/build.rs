// no commands are exposed to the web view: only Orion's Rust code calls the plugin
fn main() {
    tauri_plugin::Builder::new(&[]).android_path("android").build();
}
