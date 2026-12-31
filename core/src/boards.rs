//! Desktop side of Project: read lines of text from any number of boards.
//! BLE boards use the Nordic UART service or the HM-10 service; on Linux,
//! paired classic modules (HC-05) are read over RFCOMM.
use anyhow::{anyhow, Result};
use btleplug::api::{Central, CharPropFlags, Manager as _, Peripheral as _, ScanFilter};
use btleplug::platform::{Manager, Peripheral};
use futures_util::StreamExt;
use std::time::Duration;
use uuid::Uuid;

pub const UART: Uuid = Uuid::from_u128(0x6e400001_b5a3_f393_e0a9_e50e24dcca9e);
pub const HM10: Uuid = Uuid::from_u128(0x0000ffe0_0000_1000_8000_00805f9b34fb);

/// Cut a byte stream into lines, whatever size the packets are.
#[derive(Default)]
pub struct Lines(Vec<u8>);
impl Lines {
    pub fn push(&mut self, data: &[u8], mut line: impl FnMut(String)) {
        for &b in data {
            if b == b'\n' {
                let text = String::from_utf8_lossy(&self.0).trim().to_string();
                self.0.clear();
                if !text.is_empty() {
                    line(text);
                }
            } else if self.0.len() < 4096 {
                self.0.push(b);
            }
        }
    }
}

async fn adapter() -> Result<btleplug::platform::Adapter> {
    let manager = Manager::new().await?;
    manager.adapters().await?.into_iter().next().ok_or_else(|| anyhow!("no Bluetooth adapter"))
}

/// Boards in range as (id, name, "ble" | "classic").
pub async fn scan() -> Result<Vec<(String, String, &'static str)>> {
    let mut found = Vec::new();
    let adapter = adapter().await?;
    adapter.start_scan(ScanFilter::default()).await?;
    tokio::time::sleep(Duration::from_secs(4)).await;
    for p in adapter.peripherals().await? {
        let Some(props) = p.properties().await? else { continue };
        if props.services.contains(&UART) || props.services.contains(&HM10) {
            let name = props.local_name.unwrap_or_else(|| "BLE board".into());
            found.push((p.id().to_string(), name, "ble"));
        }
    }
    let _ = adapter.stop_scan().await;
    #[cfg(target_os = "linux")]
    match classic::paired().await {
        Ok(more) => found.extend(more),
        Err(e) => eprintln!("classic Bluetooth: {e}"),
    }
    Ok(found)
}

struct Disconnect(Option<Peripheral>);
impl Drop for Disconnect {
    fn drop(&mut self) {
        if let (Some(p), Ok(rt)) = (self.0.take(), tokio::runtime::Handle::try_current()) {
            rt.spawn(async move {
                let _ = p.disconnect().await;
            });
        }
    }
}

/// Stay connected and report each line until the board goes away. Dropping
/// the future disconnects.
pub async fn run(id: &str, mut line: impl FnMut(String) + Send, mut up: impl FnMut() + Send) -> Result<()> {
    #[cfg(target_os = "linux")]
    if let Some(address) = id.strip_prefix("classic:") {
        return classic::run(address, line, up).await;
    }
    let adapter = adapter().await?;
    let mut peripheral = None;
    for attempt in 0..2 {
        for p in adapter.peripherals().await? {
            if p.id().to_string() == id {
                peripheral = Some(p);
            }
        }
        if peripheral.is_some() || attempt == 1 {
            break;
        }
        adapter.start_scan(ScanFilter::default()).await?;
        tokio::time::sleep(Duration::from_secs(4)).await;
        let _ = adapter.stop_scan().await;
    }
    let p = peripheral.ok_or_else(|| anyhow!("board is not in range"))?;
    tokio::time::timeout(Duration::from_secs(20), p.connect()).await??;
    let _guard = Disconnect(Some(p.clone()));
    p.discover_services().await?;
    let mut notes = p.notifications().await?;
    let mut listening = false;
    // boards disagree on which characteristic talks (micro:bit swaps them), so
    // listen to whatever in these services can notify
    for c in p.characteristics() {
        if (c.service_uuid == UART || c.service_uuid == HM10)
            && c.properties.intersects(CharPropFlags::NOTIFY | CharPropFlags::INDICATE)
        {
            p.subscribe(&c).await?;
            listening = true;
        }
    }
    if !listening {
        return Err(anyhow!("this device does not send Orion data"));
    }
    up();
    let mut lines = Lines::default();
    loop {
        match tokio::time::timeout(Duration::from_secs(3), notes.next()).await {
            Ok(Some(n)) => lines.push(&n.value, &mut line),
            Ok(None) => break,
            Err(_) if !p.is_connected().await.unwrap_or(false) => break,
            Err(_) => {}
        }
    }
    Ok(())
}

#[cfg(target_os = "linux")]
mod classic {
    use super::*;
    use tokio::io::AsyncReadExt;

    const SERIAL: Uuid = Uuid::from_u128(0x00001101_0000_1000_8000_00805f9b34fb);

    pub async fn paired() -> Result<Vec<(String, String, &'static str)>> {
        let session = bluer::Session::new().await?;
        let adapter = session.default_adapter().await?;
        let mut out = Vec::new();
        for address in adapter.device_addresses().await? {
            let d = adapter.device(address)?;
            if d.is_paired().await? && d.uuids().await?.is_some_and(|u| u.contains(&SERIAL)) {
                out.push((format!("classic:{address}"), d.alias().await?, "classic"));
            }
        }
        Ok(out)
    }

    pub async fn run(address: &str, mut line: impl FnMut(String) + Send, mut up: impl FnMut() + Send) -> Result<()> {
        let address: bluer::Address = address.parse()?;
        // HC-05 and friends serve on channel 1
        let mut stream = bluer::rfcomm::Stream::connect(bluer::rfcomm::SocketAddr::new(address, 1)).await?;
        up();
        let (mut lines, mut buf) = (Lines::default(), [0u8; 512]);
        loop {
            let n = stream.read(&mut buf).await?;
            if n == 0 {
                return Ok(());
            }
            lines.push(&buf[..n], &mut line);
        }
    }
}
