//! The Orion folder. Every path that comes from the UI, the terminal or the
//! network goes through `resolve`, which refuses anything outside the folder.
use anyhow::{bail, Result};
use std::path::{Component, Path, PathBuf};

pub const DIRS: [&str; 7] = ["models", "chat", "received", "music", "backgrounds", "captures", "projects"];

#[derive(Clone, Debug)]
pub struct Sandbox {
    root: PathBuf,
}

impl Sandbox {
    pub fn open(root: impl Into<PathBuf>) -> Result<Self> {
        let root = root.into();
        std::fs::create_dir_all(&root)?;
        let root = root.canonicalize()?;
        let s = Self { root };
        for d in DIRS {
            std::fs::create_dir_all(s.resolve(d)?)?;
        }
        Ok(s)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Relative path -> absolute path inside the folder. Rejects `..`,
    /// absolute paths, drive letters and symlinks anywhere on the way.
    pub fn resolve(&self, rel: &str) -> Result<PathBuf> {
        let mut out = self.root.clone();
        for c in Path::new(rel).components() {
            match c {
                Component::Normal(p) => {
                    if p.to_string_lossy().contains(['\\', ':']) {
                        bail!("blocked: outside the Orion folder");
                    }
                    out.push(p);
                    if std::fs::symlink_metadata(&out).is_ok_and(|m| m.file_type().is_symlink()) {
                        bail!("blocked: links are not followed");
                    }
                }
                Component::CurDir => {}
                _ => bail!("blocked: outside the Orion folder"),
            }
        }
        Ok(out)
    }

    pub fn list(&self, rel: &str) -> Result<Vec<String>> {
        let mut v: Vec<String> = std::fs::read_dir(self.resolve(rel)?)?
            .filter_map(|e| e.ok())
            .map(|e| {
                let slash = if e.path().is_dir() { "/" } else { "" };
                format!("{}{slash}", e.file_name().to_string_lossy())
            })
            .collect();
        v.sort();
        Ok(v)
    }

    /// A new, non-clashing file path for a name supplied by someone else.
    pub fn new_file(&self, dir: &str, name: &str) -> Result<PathBuf> {
        let clean = safe_name(name);
        let base = self.resolve(dir)?;
        let (stem, ext) = match clean.rsplit_once('.') {
            Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")),
            _ => (clean.clone(), String::new()),
        };
        let mut p = base.join(&clean);
        let mut n = 2;
        while std::fs::symlink_metadata(&p).is_ok() {
            p = base.join(format!("{stem}-{n}{ext}"));
            n += 1;
        }
        Ok(p)
    }
}

pub fn safe_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or("");
    let s: String = last
        .chars()
        .filter(|c| c.is_alphanumeric() || " ._-()".contains(*c))
        .take(100)
        .collect();
    let s = s.trim_matches([' ', '.']).to_string();
    if s.is_empty() { "file".into() } else { s }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_inside() {
        let t = std::env::temp_dir().join(format!("orion-sb-{}", std::process::id()));
        let s = Sandbox::open(&t).unwrap();
        for bad in ["../x", "/etc/passwd", "models/../../x", "C:\\x", "a\\..\\b"] {
            assert!(s.resolve(bad).is_err(), "{bad}");
        }
        assert!(s.resolve("models/a.gguf").unwrap().starts_with(s.root()));
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/etc", s.root().join("out")).unwrap();
            assert!(s.resolve("out/passwd").is_err());
        }
        assert_eq!(safe_name("../../.bashrc"), "bashrc");
        std::fs::write(s.new_file("chat", "a.txt").unwrap(), "1").unwrap();
        assert!(s.new_file("chat", "a.txt").unwrap().ends_with("a-2.txt"));
        std::fs::remove_dir_all(t).unwrap();
    }
}
