//! Who this copy of Orion is, and whom its owner has accepted.
//!
//! `identity.key` is a random Ed25519 secret; the ID people compare is a hash
//! of the public half. Messages are signed, so another device cannot claim the
//! ID without the key. They are NOT encrypted.
use crate::sandbox::Sandbox;
use anyhow::{anyhow, bail, Result};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap};
use std::io::Write;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub const KEY_FILE: &str = "identity.key";
pub const PEOPLE_FILE: &str = "people.json";
/// How far apart two devices' clocks may be.
const WINDOW: u64 = 600;

pub struct Identity {
    sb: Sandbox,
    key: SigningKey,
    people: Mutex<BTreeMap<String, String>>,
    seen: Mutex<HashMap<String, u64>>,
}

pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn unhex<const N: usize>(s: &str) -> Result<[u8; N]> {
    if s.len() != N * 2 || !s.is_ascii() {
        bail!("malformed identity data");
    }
    let mut out = [0; N];
    for (i, o) in out.iter_mut().enumerate() {
        *o = u8::from_str_radix(&s[i * 2..i * 2 + 2], 16)?;
    }
    Ok(out)
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// `ORN-XXXX-XXXX-XXXX-XXXX`, 64 bits of the public key's hash.
fn id_of(public: &[u8; 32]) -> String {
    let h = hex(&Sha256::digest(public)[..8]).to_uppercase();
    format!("ORN-{}-{}-{}-{}", &h[..4], &h[4..8], &h[8..12], &h[12..])
}

fn check_sig(key: &str, sig: &str, message: &str) -> Result<String> {
    let public = unhex::<32>(key)?;
    let vk = VerifyingKey::from_bytes(&public).map_err(|_| anyhow!("malformed identity data"))?;
    vk.verify(message.as_bytes(), &Signature::from_bytes(&unhex::<64>(sig)?))
        .map_err(|_| anyhow!("identity check failed"))?;
    Ok(id_of(&public))
}

/// Everything in a request that must not be altered.
fn signed_part(req: &Value) -> String {
    let fields = ["op", "from", "text", "name", "size", "sha", "reply", "to", "ts", "nonce"];
    json!(["orion-msg", fields.map(|f| &req[f])]).to_string()
}

impl Identity {
    pub fn load_or_create(sb: &Sandbox) -> Result<Self> {
        let path = sb.resolve(KEY_FILE)?;
        let seed: [u8; 32] = match std::fs::read(&path) {
            Ok(b) => b.try_into().map_err(|_| anyhow!("identity.key is damaged"))?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                let mut seed = [0; 32];
                getrandom::getrandom(&mut seed).map_err(|e| anyhow!("{e}"))?;
                let mut o = std::fs::OpenOptions::new();
                o.write(true).create_new(true);
                #[cfg(unix)]
                std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
                o.open(&path)?.write_all(&seed)?;
                seed
            }
            Err(e) => return Err(e.into()),
        };
        let people = std::fs::read(sb.resolve(PEOPLE_FILE)?)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        Ok(Self { sb: sb.clone(), key: SigningKey::from_bytes(&seed), people: Mutex::new(people), seen: Default::default() })
    }

    /// Forget the key and everyone accepted: used when a new account is registered.
    pub fn reset(sb: &Sandbox) -> Result<()> {
        for f in [KEY_FILE, PEOPLE_FILE] {
            match std::fs::remove_file(sb.resolve(f)?) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.into()),
                _ => {}
            }
        }
        Ok(())
    }

    fn public_hex(&self) -> String {
        hex(self.key.verifying_key().as_bytes())
    }

    pub fn id(&self) -> String {
        id_of(self.key.verifying_key().as_bytes())
    }

    pub fn sign_request(&self, req: &mut Value, to: &str) {
        req["to"] = json!(to);
        req["ts"] = json!(now());
        req["nonce"] = json!(crate::token());
        req["key"] = json!(self.public_hex());
        req["sig"] = json!(hex(&self.key.sign(signed_part(req).as_bytes()).to_bytes()));
    }

    /// The sender's ID, if the message is genuine, meant for us and new.
    pub fn verify_request(&self, req: &Value) -> Result<String> {
        let text = |k: &str| req[k].as_str().unwrap_or("");
        if text("sig").is_empty() {
            bail!("this Orion is too old: update it");
        }
        let id = check_sig(text("key"), text("sig"), &signed_part(req))?;
        if text("to") != self.id() {
            bail!("that message was meant for a different device");
        }
        let (t, n) = (req["ts"].as_u64().unwrap_or(0), now());
        if t.abs_diff(n) > WINDOW {
            bail!("check the date and time on both devices");
        }
        let mut seen = self.seen.lock().unwrap();
        seen.retain(|_, at| n.saturating_sub(*at) <= WINDOW * 2);
        if seen.insert(format!("{id}{}", text("nonce")), n).is_some() {
            bail!("repeated message");
        }
        Ok(id)
    }

    /// Answer to "who are you?": signs the asker's random number.
    pub fn hello(&self, name: &str, nonce: &str) -> Value {
        let sig = self.key.sign(json!(["orion-hello", nonce, name]).to_string().as_bytes());
        json!({"name": name, "key": self.public_hex(), "sig": hex(&sig.to_bytes())})
    }

    pub fn check_hello(reply: &Value, nonce: &str) -> Result<(String, String)> {
        let name = reply["name"].as_str().unwrap_or("");
        let msg = json!(["orion-hello", nonce, name]).to_string();
        let id = check_sig(reply["key"].as_str().unwrap_or(""), reply["sig"].as_str().unwrap_or(""), &msg)?;
        Ok((id, name.chars().take(32).collect()))
    }

    /// "known", "clash" (an accepted person already has this name) or "new".
    pub fn status(&self, id: &str, name: &str) -> &'static str {
        let p = self.people.lock().unwrap();
        if p.contains_key(id) {
            "known"
        } else if p.values().any(|n| n.to_lowercase() == name.to_lowercase()) {
            "clash"
        } else {
            "new"
        }
    }

    pub fn accepted(&self, id: &str) -> bool {
        self.people.lock().unwrap().contains_key(id)
    }

    pub fn people(&self) -> BTreeMap<String, String> {
        self.people.lock().unwrap().clone()
    }

    /// `name` of `None` removes the person.
    pub fn set_person(&self, id: &str, name: Option<&str>) -> Result<()> {
        let mut p = self.people.lock().unwrap();
        match name {
            Some(n) => p.insert(id.into(), n.chars().take(32).collect()),
            None => p.remove(id),
        };
        std::fs::write(self.sb.resolve(PEOPLE_FILE)?, serde_json::to_vec_pretty(&*p)?)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make(tag: &str) -> Identity {
        let d = std::env::temp_dir().join(format!("orion-id-{tag}-{}", crate::token()));
        Identity::load_or_create(&Sandbox::open(d).unwrap()).unwrap()
    }

    #[test]
    fn signatures_and_trust() {
        let (a, b, c) = (make("a"), make("b"), make("c"));
        assert_ne!(a.id(), b.id());
        assert_eq!(a.id().len(), 23);
        let mut m = json!({"op":"chat","from":"A","text":"hi"});
        a.sign_request(&mut m, &b.id());
        assert_eq!(b.verify_request(&m).unwrap(), a.id());
        assert!(b.verify_request(&m).is_err(), "replay");
        assert!(c.verify_request(&m).is_err(), "relayed to someone else");
        let mut forged = m.clone();
        forged["text"] = json!("send money");
        assert!(b.verify_request(&forged).is_err());
        // c copies a's public key but cannot sign with it
        let mut fake = json!({"op":"chat","from":"A","text":"x"});
        c.sign_request(&mut fake, &b.id());
        fake["key"] = m["key"].clone();
        assert!(b.verify_request(&fake).is_err());

        let h = a.hello("A", "n1");
        assert_eq!(Identity::check_hello(&h, "n1").unwrap(), (a.id(), "A".into()));
        assert!(Identity::check_hello(&h, "n2").is_err());

        assert_eq!(b.status(&a.id(), "A"), "new");
        b.set_person(&a.id(), Some("A")).unwrap();
        assert_eq!(b.status(&a.id(), "A"), "known");
        assert_eq!(b.status(&c.id(), "a"), "clash");
        assert_eq!(Identity::load_or_create(&b.sb).unwrap().people().len(), 1);
    }
}
