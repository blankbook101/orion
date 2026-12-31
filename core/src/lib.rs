pub mod auth;
#[cfg(all(feature = "ble", not(any(target_os = "android", target_os = "ios"))))]
pub mod boards;
pub mod camera;
pub mod engine;
pub mod identity;
pub mod models;
pub mod net;
pub mod sandbox;
#[cfg(all(feature = "ble", not(any(target_os = "android", target_os = "ios"))))]
pub mod ble;

/// Six random digits used to pair devices on the same hotspot or Bluetooth link.
pub fn pairing_code() -> String {
    let mut b = [0u8; 4];
    getrandom::getrandom(&mut b).expect("os random");
    format!("{:06}", u32::from_le_bytes(b) % 1_000_000)
}

pub fn token() -> String {
    let mut b = [0u8; 24];
    getrandom::getrandom(&mut b).expect("os random");
    b.iter().map(|x| format!("{x:02x}")).collect()
}
