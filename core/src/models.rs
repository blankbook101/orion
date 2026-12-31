//! Catalogue, hardware fit and verified downloads from Hugging Face.
use crate::sandbox::Sandbox;
use anyhow::{anyhow, bail, Context, Result};
use futures_util::StreamExt;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::sync::atomic::{AtomicBool, Ordering};
use tokio::io::AsyncWriteExt;

#[derive(Serialize, Clone, Copy)]
pub struct Model {
    pub id: &'static str,
    pub name: &'static str,
    pub company: &'static str,
    pub gb: f64,
    pub repo: &'static str,
    #[serde(skip)]
    rank: u8,
}

macro_rules! m {
    ($id:literal,$n:literal,$c:literal,$g:literal,$r:literal,$k:literal) => {
        Model { id: $id, name: $n, company: $c, gb: $g, repo: $r, rank: $k }
    };
}

pub const CATALOG: &[Model] = &[
    m!("qwen35-08b", "Qwen3.5 0.8B", "Alibaba", 0.55, "unsloth/Qwen3.5-0.8B-GGUF", 1),
    m!("ds-r1-15b", "DeepSeek R1 Distill 1.5B", "DeepSeek", 1.1, "unsloth/DeepSeek-R1-Distill-Qwen-1.5B-GGUF", 2),
    m!("qwen35-2b", "Qwen3.5 2B", "Alibaba", 1.3, "unsloth/Qwen3.5-2B-GGUF", 3),
    m!("qwen35-4b", "Qwen3.5 4B", "Alibaba", 3.0, "bartowski/Qwen_Qwen3.5-4B-GGUF", 5),
    m!("ds-r1-8b", "DeepSeek R1 0528 8B", "DeepSeek", 5.0, "unsloth/DeepSeek-R1-0528-Qwen3-8B-GGUF", 6),
    m!("qwen35-9b", "Qwen3.5 9B", "Alibaba", 6.2, "bartowski/Qwen_Qwen3.5-9B-GGUF", 7),
    m!("moonlight-16b", "Moonlight 16B A3B", "Moonshot AI", 9.6, "mmnga/Moonlight-16B-A3B-Instruct-gguf", 4),
    m!("qwen36-35b", "Qwen3.6 35B A3B", "Alibaba", 22.0, "unsloth/Qwen3.6-35B-A3B-GGUF", 8),
];

pub fn find(id: &str) -> Result<Model> {
    CATALOG.iter().copied().find(|m| m.id == id).ok_or_else(|| anyhow!("unknown model"))
}

pub fn file_name(m: &Model) -> String {
    format!("{}.gguf", m.id)
}

pub fn need_gb(m: &Model) -> f64 {
    m.gb * 1.15 + 0.8
}

pub fn budget_gb(ram_gb: f64, mobile: bool) -> f64 {
    ram_gb * if mobile { 0.55 } else { 0.75 }
}

/// Models that fit, best first.
pub fn recommend(ram_gb: f64, mobile: bool) -> Vec<Model> {
    let b = budget_gb(ram_gb, mobile);
    let mut v: Vec<Model> = CATALOG.iter().copied().filter(|m| need_gb(m) <= b).collect();
    v.sort_by(|a, b| b.rank.cmp(&a.rank));
    v
}

fn allowed(url: &reqwest::Url) -> bool {
    let h = url.host_str().unwrap_or("");
    url.scheme() == "https" && (h == "huggingface.co" || h.ends_with(".huggingface.co") || h.ends_with(".hf.co"))
}

fn client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent("Orion/0.1")
        .connect_timeout(std::time::Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.previous().len() < 8 && allowed(a.url()) { a.follow() } else { a.error("redirect outside Hugging Face") }
        }))
        .build()?)
}

/// Pick the single-file Q4_K_M entry out of a repo tree listing.
pub fn pick(tree: &serde_json::Value) -> Option<(String, u64, String)> {
    tree.as_array()?.iter().find_map(|f| {
        let p = f.get("path")?.as_str()?;
        let l = p.to_ascii_lowercase();
        if !l.ends_with("q4_k_m.gguf") || l.contains("mmproj") || l.contains('/') {
            return None;
        }
        let lfs = f.get("lfs")?;
        Some((p.to_string(), lfs.get("size")?.as_u64()?, lfs.get("oid")?.as_str()?.to_string()))
    })
}

/// The vision projector in a repo, if the model can see. f16 first.
pub fn pick_projector(tree: &serde_json::Value) -> Option<(String, u64, String)> {
    let mut found: Vec<(String, u64, String)> = tree
        .as_array()?
        .iter()
        .filter_map(|f| {
            let p = f.get("path")?.as_str()?;
            let l = p.to_ascii_lowercase();
            if !l.contains("mmproj") || !l.ends_with(".gguf") || l.contains('/') {
                return None;
            }
            let lfs = f.get("lfs")?;
            Some((p.to_string(), lfs.get("size")?.as_u64()?, lfs.get("oid")?.as_str()?.to_string()))
        })
        .collect();
    found.sort_by_key(|f| (!f.0.to_ascii_lowercase().contains("f16"), f.1));
    found.into_iter().next()
}

pub fn projector_name(id: &str) -> String {
    format!("{id}.mmproj.gguf")
}

pub async fn download(
    sb: &Sandbox,
    id: &str,
    cancel: &AtomicBool,
    mut progress: impl FnMut(u64, u64),
) -> Result<()> {
    let m = find(id)?;
    let http = client()?;
    let tree: serde_json::Value = http
        .get(format!("https://huggingface.co/api/models/{}/tree/main", m.repo))
        .send().await?.error_for_status()?.json().await?;
    let model = pick(&tree).context("no single-file Q4_K_M model in that repository")?;
    let eyes = pick_projector(&tree);
    let total = model.1 + eyes.as_ref().map_or(0, |e| e.1);
    let base = model.1;
    fetch(sb, &http, m.repo, &model, &file_name(&m), cancel, |have| progress(have, total)).await?;
    if let Some(eyes) = eyes {
        fetch(sb, &http, m.repo, &eyes, &projector_name(m.id), cancel, |have| progress(base + have, total)).await?;
    }
    progress(total, total);
    Ok(())
}

/// One verified, resumable file into Orion/models.
async fn fetch(
    sb: &Sandbox,
    http: &reqwest::Client,
    repo: &str,
    (path, size, sha): &(String, u64, String),
    name: &str,
    cancel: &AtomicBool,
    mut progress: impl FnMut(u64),
) -> Result<()> {
    let size = *size;
    let done_path = sb.resolve(&format!("models/{name}"))?;
    if std::fs::metadata(&done_path).is_ok_and(|m| m.len() == size) {
        return Ok(());
    }
    let part = sb.resolve(&format!("models/{name}.part"))?;
    let mut hash = Sha256::new();
    let mut have = 0u64;
    if let Ok(mut f) = std::fs::File::open(&part) {
        have = std::io::copy(&mut f, &mut hash)?;
    }
    if have > size {
        std::fs::remove_file(&part)?;
        have = 0;
        hash = Sha256::new();
    }
    let free = sysinfo::Disks::new_with_refreshed_list()
        .iter()
        .filter(|d| sb.root().starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len())
        .map(|d| d.available_space());
    if free.is_some_and(|f| f < size - have + 200_000_000) {
        bail!("not enough free storage");
    }

    if have < size {
        let mut req = http.get(format!("https://huggingface.co/{repo}/resolve/main/{path}"));
        if have > 0 {
            req = req.header("Range", format!("bytes={have}-"));
        }
        let res = req.send().await?.error_for_status()?;
        if have > 0 && res.status() != reqwest::StatusCode::PARTIAL_CONTENT {
            have = 0;
            hash = Sha256::new();
        }
        let mut out = tokio::fs::OpenOptions::new()
            .create(true).write(true).append(have > 0).truncate(have == 0)
            .open(&part).await?;
        let mut body = res.bytes_stream();
        let mut last = std::time::Instant::now();
        while let Some(chunk) = body.next().await {
            if cancel.load(Ordering::Relaxed) {
                out.flush().await?;
                bail!("cancelled");
            }
            let chunk = chunk?;
            have += chunk.len() as u64;
            if have > size {
                bail!("server sent more data than expected");
            }
            hash.update(&chunk);
            out.write_all(&chunk).await?;
            if last.elapsed().as_millis() > 300 {
                last = std::time::Instant::now();
                progress(have);
            }
        }
        out.flush().await?;
    }
    if have != size {
        bail!("download stopped early; press download again to resume");
    }
    let got: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if !got.eq_ignore_ascii_case(&sha) {
        std::fs::remove_file(&part)?;
        bail!("checksum mismatch; file deleted");
    }
    std::fs::rename(&part, &done_path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fit_and_pick() {
        assert_eq!(recommend(8.0, true)[0].id, "qwen35-4b");
        assert_eq!(recommend(16.0, false)[0].id, "qwen35-9b");
        assert!(recommend(2.0, true).is_empty());
        let v = serde_json::json!([
            {"path":"mmproj-BF16.gguf","lfs":{"oid":"q","size":9}},
            {"path":"mmproj-F32.gguf","lfs":{"oid":"r","size":20}}]);
        assert_eq!(pick_projector(&v).unwrap().0, "mmproj-BF16.gguf");
        let t = serde_json::json!([
            {"path":"mmproj-Q4_K_M.gguf","lfs":{"oid":"a","size":1}},
            {"path":"X-UD-Q2.gguf","lfs":{"oid":"b","size":2}},
            {"path":"X-Q4_K_M.gguf","lfs":{"oid":"c","size":3}}]);
        assert_eq!(pick(&t), Some(("X-Q4_K_M.gguf".into(), 3, "c".into())));
        assert!(!allowed(&"https://evil.com/huggingface.co".parse().unwrap()));
        assert!(allowed(&"https://cas-bridge.xethub.hf.co/x".parse().unwrap()));
    }
}
