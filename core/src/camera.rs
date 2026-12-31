//! Video from a board's own web server (ESP32-CAM style MJPEG), local network only.
use anyhow::{anyhow, bail, Result};
use futures_util::StreamExt;

/// Only addresses on the local network: a board must not send us to the internet.
pub fn local_url(url: &str) -> Result<reqwest::Url> {
    let u = reqwest::Url::parse(url)?;
    let host = u.host_str().ok_or_else(|| anyhow!("no host"))?;
    let local = host.parse::<std::net::Ipv4Addr>().map(|ip| ip.is_private()).unwrap_or(false) || host.ends_with(".local");
    if u.scheme() != "http" || !local {
        bail!("only http addresses on the local network can be shown");
    }
    Ok(u)
}

/// Whole JPEGs out of an MJPEG byte stream.
#[derive(Default)]
pub struct Frames(Vec<u8>);
impl Frames {
    pub fn push(&mut self, data: &[u8]) -> Option<Vec<u8>> {
        self.0.extend_from_slice(data);
        let mut latest = None;
        loop {
            let Some(start) = self.0.windows(2).position(|w| w == [0xff, 0xd8]) else { break };
            let Some(end) = self.0[start..].windows(2).position(|w| w == [0xff, 0xd9]) else { break };
            latest = Some(self.0[start..start + end + 2].to_vec());
            self.0.drain(..start + end + 2);
        }
        if self.0.len() > 2_000_000 {
            self.0.clear();
        }
        latest
    }
}

pub async fn watch(url: &str, mut frame: impl FnMut(Vec<u8>) + Send) -> Result<()> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(std::time::Duration::from_secs(8))
        .build()?;
    let mut body = client.get(local_url(url)?).send().await?.error_for_status()?.bytes_stream();
    let mut frames = Frames::default();
    let mut last = std::time::Instant::now();
    while let Some(chunk) = body.next().await {
        if let Some(jpeg) = frames.push(&chunk?) {
            // about ten frames a second is plenty for a preview
            if last.elapsed().as_millis() >= 100 {
                last = std::time::Instant::now();
                frame(jpeg);
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_only_and_frames() {
        assert!(local_url("http://192.168.4.1:81/stream").is_ok());
        assert!(local_url("http://8.8.8.8/x").is_err() && local_url("file:///etc/passwd").is_err());
        let mut f = Frames::default();
        assert!(f.push(&[0, 0xff, 0xd8, 1]).is_none());
        assert_eq!(f.push(&[2, 0xff, 0xd9, 9]).unwrap(), [0xff, 0xd8, 1, 2, 0xff, 0xd9]);
    }
}
