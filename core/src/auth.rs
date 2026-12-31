//! One local account per device. Only an Argon2 hash of the password is stored.
//! This locks the app; it does not encrypt the files in the Orion folder.
use crate::sandbox::Sandbox;
use anyhow::{anyhow, bail, Result};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use serde::{Deserialize, Serialize};
use std::io::Write;

pub const FILE: &str = "accounts.json";

#[derive(Serialize, Deserialize)]
struct Account {
    username: String,
    hash: String,
}

pub fn registered(sb: &Sandbox) -> bool {
    // a damaged file still counts, so it cannot be silently replaced
    sb.resolve(FILE).is_ok_and(|p| p.exists())
}

const SIGNED_OUT: &str = "signed_out";

/// People stay signed in across restarts and updates until they sign out.
/// Accounts made by earlier versions have no marker, so they stay signed in too.
pub fn stays_signed_in(sb: &Sandbox) -> bool {
    let intact = sb.resolve(FILE).ok().and_then(|p| std::fs::read(p).ok());
    intact.is_some_and(|b| serde_json::from_slice::<Account>(&b).is_ok())
        && sb.resolve(SIGNED_OUT).is_ok_and(|p| !p.exists())
}

/// Remember whether the next start should ask for the password.
pub fn set_signed_out(sb: &Sandbox, out: bool) -> Result<()> {
    let p = sb.resolve(SIGNED_OUT)?;
    if out {
        std::fs::write(p, b"")?;
    } else if p.exists() {
        std::fs::remove_file(p)?;
    }
    Ok(())
}

pub fn register(sb: &Sandbox, username: &str, password: &str) -> Result<String> {
    let username = username.trim();
    if !(2..=32).contains(&username.chars().count()) {
        bail!("Username must be 2 to 32 characters.");
    }
    if !(6..=128).contains(&password.chars().count()) {
        bail!("Password must be 6 to 128 characters.");
    }
    let mut salt = [0u8; 16];
    getrandom::getrandom(&mut salt).map_err(|e| anyhow!("{e}"))?;
    let salt = SaltString::encode_b64(&salt).map_err(|e| anyhow!("{e}"))?;
    let hash = Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| anyhow!("{e}"))?
        .to_string();
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    let mut f = opts
        .open(sb.resolve(FILE)?)
        .map_err(|_| anyhow!("An account already exists on this device."))?;
    f.write_all(&serde_json::to_vec(&Account { username: username.into(), hash })?)?;
    Ok(username.into())
}

pub fn login(sb: &Sandbox, username: &str, password: &str) -> Result<String> {
    let bytes = std::fs::read(sb.resolve(FILE)?).map_err(|_| anyhow!("No account yet."))?;
    let a: Account = serde_json::from_slice(&bytes).map_err(|_| anyhow!("The account file is damaged."))?;
    let hash = PasswordHash::new(&a.hash).map_err(|_| anyhow!("The account file is damaged."))?;
    let ok = Argon2::default().verify_password(password.as_bytes(), &hash).is_ok();
    if !ok || !a.username.eq_ignore_ascii_case(username.trim()) {
        bail!("Wrong username or password.");
    }
    Ok(a.username)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn register_then_login() {
        let dir = std::env::temp_dir().join(format!("orion-auth-{}", crate::token()));
        let sb = Sandbox::open(dir.clone()).unwrap();
        assert!(!registered(&sb) && login(&sb, "lemon", "secret1").is_err());
        assert!(!stays_signed_in(&sb));
        assert!(register(&sb, "Lemon", "123").is_err());
        assert_eq!(register(&sb, " Lemon ", "secret1").unwrap(), "Lemon");
        assert!(registered(&sb));
        assert!(register(&sb, "Other", "secret2").is_err());
        assert_eq!(login(&sb, "lemon", "secret1").unwrap(), "Lemon");
        assert!(login(&sb, "Lemon", "secret2").is_err());
        assert!(login(&sb, "Other", "secret1").is_err());
        let stored = std::fs::read_to_string(dir.join(FILE)).unwrap();
        assert!(!stored.contains("secret1") && stored.contains("$argon2id$"));
        assert!(stays_signed_in(&sb));
        set_signed_out(&sb, true).unwrap();
        assert!(!stays_signed_in(&sb));
        set_signed_out(&sb, false).unwrap();
        assert!(stays_signed_in(&sb));
        std::fs::write(dir.join(FILE), "broken").unwrap();
        assert!(!stays_signed_in(&sb));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
