//! Desktop Bluetooth LE text link (remote AI and chat). Messages are JSON
//! lines split into small chunks. Not available on Android/iOS in this build.
use crate::net::{respond, HostConfig};
use std::sync::Arc;
use anyhow::{anyhow, bail, Result};
use ble_peripheral_rust::{
    gatt::{
        characteristic::Characteristic,
        peripheral_event::{PeripheralEvent, RequestResponse, WriteRequestResponse},
        properties::{AttributePermission, CharacteristicProperty as P},
        service::Service,
    },
    Peripheral, PeripheralImpl,
};
use btleplug::api::{Central, Manager as _, Peripheral as _, ScanFilter, WriteType};
use futures_util::StreamExt;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Duration;
use uuid::Uuid;

const SERVICE: Uuid = Uuid::from_u128(0x6f72696f_6e00_4000_8000_000000000001);
const RX: Uuid = Uuid::from_u128(0x6f72696f_6e00_4000_8000_000000000002);
const TX: Uuid = Uuid::from_u128(0x6f72696f_6e00_4000_8000_000000000003);
const CHUNK: usize = 180;

pub async fn host(name: String, cfg: Arc<HostConfig>) -> Result<tokio::task::JoinHandle<()>> {
    let (tx, mut rx) = tokio::sync::mpsc::channel(64);
    let mut p = Peripheral::new(tx).await.map_err(|e| anyhow!("Bluetooth: {e}"))?;
    let mut tries = 0;
    while !p.is_powered().await.map_err(|e| anyhow!("Bluetooth: {e}"))? {
        tries += 1;
        if tries > 20 {
            bail!("Bluetooth is off");
        }
        tokio::time::sleep(Duration::from_millis(150)).await;
    }
    let ch = |uuid, properties, permissions| Characteristic { uuid, properties, permissions, value: None, descriptors: vec![] };
    p.add_service(&Service {
        uuid: SERVICE,
        primary: true,
        characteristics: vec![
            ch(RX, vec![P::Write], vec![AttributePermission::Writeable]),
            ch(TX, vec![P::Notify], vec![AttributePermission::Readable]),
        ],
    })
    .await
    .map_err(|e| anyhow!("Bluetooth: {e}"))?;
    p.start_advertising(&name, &[SERVICE]).await.map_err(|e| anyhow!("Bluetooth: {e}"))?;

    Ok(tokio::spawn(async move {
        let mut buffers: HashMap<String, Vec<u8>> = HashMap::new();
        let mut bad = 0u32;
        while let Some(ev) = rx.recv().await {
            let PeripheralEvent::WriteRequest { request, value, responder, .. } = ev else { continue };
            let _ = responder.send(WriteRequestResponse { response: RequestResponse::Success });
            let buf = buffers.entry(request.client.clone()).or_default();
            buf.extend(value);
            if buf.len() > 16_000 {
                buf.clear();
            }
            if buf.last() != Some(&b'\n') {
                continue;
            }
            let msg: Value = serde_json::from_slice(buf).unwrap_or_default();
            buffers.remove(&request.client);
            let reply = if bad >= 10 {
                json!({"error":"locked after too many wrong codes; restart hosting"})
            } else if msg["code"].as_str() != Some(cfg.code.as_str()) {
                bad += 1;
                json!({"error":"wrong pairing code"})
            } else {
                respond(&cfg, &msg, "bluetooth").await
            };
            for part in format!("{reply}\n").into_bytes().chunks(CHUNK) {
                if p.update_characteristic(TX, part.to_vec()).await.is_err() {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        }
    }))
}

async fn adapter() -> Result<btleplug::platform::Adapter> {
    let manager = btleplug::platform::Manager::new().await?;
    manager.adapters().await?.into_iter().next().ok_or_else(|| anyhow!("no Bluetooth adapter"))
}

/// Orion hosts in range as (device, name, peripheral).
async fn search(stop_at: Option<&str>) -> Result<Vec<(String, String, btleplug::platform::Peripheral)>> {
    let adapter = adapter().await?;
    adapter.start_scan(ScanFilter { services: vec![SERVICE] }).await?;
    let mut found: Vec<(String, String, btleplug::platform::Peripheral)> = Vec::new();
    for _ in 0..20 {
        tokio::time::sleep(Duration::from_millis(200)).await;
        for p in adapter.peripherals().await? {
            let id = p.id().to_string();
            let Some(props) = p.properties().await? else { continue };
            if !props.services.contains(&SERVICE) || found.iter().any(|f| f.0 == id) {
                continue;
            }
            let name = props.local_name.unwrap_or_else(|| "Orion device".into());
            found.push((id, name.trim_start_matches("Orion-").to_string(), p));
        }
        if stop_at.is_some_and(|want| found.iter().any(|f| f.0 == want)) {
            break;
        }
    }
    adapter.stop_scan().await.ok();
    Ok(found)
}

/// Orion hosts in range, for the user to choose from.
pub async fn scan() -> Result<Vec<(String, String)>> {
    Ok(search(None).await?.into_iter().map(|f| (f.0, f.1)).collect())
}

/// Connect to the chosen host, send one message, await the reply.
pub async fn request(device: &str, req: Value) -> Result<Value> {
    let p = search(Some(device))
        .await?
        .into_iter()
        .find(|f| f.0 == device)
        .ok_or_else(|| anyhow!("that device is no longer in range"))?
        .2;
    p.connect().await?;
    let out = exchange(&p, req).await;
    p.disconnect().await.ok();
    out
}

async fn exchange(p: &btleplug::platform::Peripheral, req: Value) -> Result<Value> {
    p.discover_services().await?;
    let chars = p.characteristics();
    let rx = chars.iter().find(|c| c.uuid == RX).ok_or_else(|| anyhow!("not an Orion host"))?;
    let tx = chars.iter().find(|c| c.uuid == TX).ok_or_else(|| anyhow!("not an Orion host"))?;
    p.subscribe(tx).await?;
    let mut notes = p.notifications().await?;
    for part in format!("{req}\n").into_bytes().chunks(CHUNK) {
        p.write(rx, part, WriteType::WithResponse).await?;
    }
    let mut buf = Vec::new();
    tokio::time::timeout(Duration::from_secs(600), async {
        while let Some(n) = notes.next().await {
            if n.uuid == TX {
                buf.extend(n.value);
                if buf.last() == Some(&b'\n') {
                    return Ok(());
                }
            }
        }
        Err(anyhow!("Bluetooth link closed"))
    })
    .await??;
    let v: Value = serde_json::from_slice(&buf)?;
    match v["error"].as_str() {
        Some(e) => bail!("{e}"),
        None => Ok(v),
    }
}
