//! On-device inference. One thread owns the llama.cpp model.
use anyhow::{anyhow, Result};
use std::path::PathBuf;
use std::sync::mpsc;

struct Job {
    model: PathBuf,
    turns: Vec<(String, String)>,
    /// (projector file, encoded JPEG/PNG) for models that can see
    picture: Option<(PathBuf, Vec<u8>)>,
    on_token: Box<dyn FnMut(&str) + Send>,
    reply: tokio::sync::oneshot::Sender<Result<String>>,
}

#[derive(Clone)]
pub struct Engine {
    tx: mpsc::Sender<Job>,
}

impl Default for Engine {
    fn default() -> Self {
        let (tx, rx) = mpsc::channel::<Job>();
        std::thread::spawn(move || run(rx));
        Self { tx }
    }
}

impl Engine {
    /// `turns` is (role, content), oldest first, ending with the user message.
    pub async fn chat(
        &self,
        model: PathBuf,
        turns: Vec<(String, String)>,
        picture: Option<(PathBuf, Vec<u8>)>,
        on_token: impl FnMut(&str) + Send + 'static,
    ) -> Result<String> {
        let (reply, rx) = tokio::sync::oneshot::channel();
        self.tx
            .send(Job { model, turns, picture, on_token: Box::new(on_token), reply })
            .map_err(|_| anyhow!("model thread stopped"))?;
        rx.await.map_err(|_| anyhow!("the model failed while answering"))?
    }
}

/// Reasoning models wrap their scratch work in <think>…</think>.
pub fn strip_think(s: &str) -> String {
    match s.rsplit_once("</think>") {
        Some((_, after)) => after.trim().to_string(),
        None => s.replace("<think>", "").trim().to_string(),
    }
}

#[cfg(not(feature = "llm"))]
fn run(rx: mpsc::Receiver<Job>) {
    for j in rx {
        let _ = j.reply.send(Err(anyhow!("this build has no inference engine")));
    }
}

#[cfg(feature = "llm")]
fn run(rx: mpsc::Receiver<Job>) {
    use llama_cpp_2::llama_backend::LlamaBackend;
    use llama_cpp_2::model::{params::LlamaModelParams, LlamaModel};

    let backend = match LlamaBackend::init() {
        Ok(b) => b,
        Err(e) => {
            for j in rx {
                let _ = j.reply.send(Err(anyhow!("llama.cpp did not start: {e}")));
            }
            return;
        }
    };
    let mut loaded: Option<(PathBuf, LlamaModel)> = None;
    for mut job in rx {
        if loaded.as_ref().map(|(p, _)| p) != Some(&job.model) {
            loaded = None; // free the old model before loading the next
            if !job.model.is_file() {
                let _ = job.reply.send(Err(anyhow!("the model file is missing")));
                continue;
            }
            let params = LlamaModelParams::default().with_n_gpu_layers(999);
            match LlamaModel::load_from_file(&backend, &job.model, &params) {
                Ok(m) => loaded = Some((job.model.clone(), m)),
                Err(e) => {
                    let _ = job.reply.send(Err(anyhow!("could not load the model: {e}")));
                    continue;
                }
            }
        }
        let model = &loaded.as_ref().unwrap().1;
        let out = generate(&backend, model, &job.turns, job.picture.as_ref(), &mut job.on_token);
        let _ = job.reply.send(out);
    }
}

#[cfg(feature = "llm")]
fn generate(
    backend: &llama_cpp_2::llama_backend::LlamaBackend,
    model: &llama_cpp_2::model::LlamaModel,
    turns: &[(String, String)],
    picture: Option<&(PathBuf, Vec<u8>)>,
    on_token: &mut dyn FnMut(&str),
) -> Result<String> {
    use llama_cpp_2::context::params::LlamaContextParams;
    use llama_cpp_2::llama_batch::LlamaBatch;
    use llama_cpp_2::model::LlamaChatMessage;
    use llama_cpp_2::sampling::LlamaSampler;

    const CTX: u32 = 4096;
    const BATCH: usize = 512;
    const MAX_NEW: usize = 768;

    let mut turns = turns.to_vec();
    if picture.is_some() {
        if let Some(last) = turns.last_mut() {
            last.1 = format!("{}\n{}", llama_cpp_2::mtmd::mtmd_default_marker(), last.1);
        }
    }
    let turns = &turns;
    let chat: Vec<LlamaChatMessage> = turns
        .iter()
        .map(|(r, c)| LlamaChatMessage::new(r.clone(), c.replace('\0', "")))
        .collect::<std::result::Result<_, _>>()?;
    let prompt = model
        .chat_template(None)
        .ok()
        .and_then(|t| model.apply_chat_template(&t, &chat, true).ok())
        .unwrap_or_else(|| {
            let mut s: String = turns.iter().map(|(r, c)| format!("<|im_start|>{r}\n{c}<|im_end|>\n")).collect();
            s.push_str("<|im_start|>assistant\n");
            s
        });
    let vocab = model.vocab();
    // add_special adds BOS where the model wants it; parse_special reads the chat markers
    let tokens = vocab.tokenize(prompt.as_bytes(), true, true);
    if tokens.len() + 16 >= CTX as usize {
        return Err(anyhow!("message is too long for the model"));
    }

    let threads = std::thread::available_parallelism().map(|n| n.get().clamp(1, 8) as i32).unwrap_or(4);
    let params = LlamaContextParams::default()
        .with_n_ctx(std::num::NonZeroU32::new(CTX))
        .with_n_batch(BATCH as u32)
        .with_n_threads(threads)
        .with_n_threads_batch(threads);
    let mut ctx = model.new_context(backend, params)?;
    let mut batch = LlamaBatch::new(BATCH, 1);
    let mut pos = 0i32;
    let mut used = tokens.len();
    if let Some((projector, image)) = picture {
        use llama_cpp_2::mtmd::{MtmdBitmap, MtmdContext, MtmdContextParams, MtmdInputText};
        let params = MtmdContextParams { n_threads: threads, print_timings: false, ..Default::default() };
        let mut eyes = MtmdContext::init_from_file(projector.to_str().ok_or_else(|| anyhow!("bad path"))?, model, &params)
            .map_err(|e| anyhow!("the vision file does not fit this model: {e}"))?;
        let bitmap = MtmdBitmap::from_buffer(&eyes, image, false).map_err(|e| anyhow!("could not read the picture: {e}"))?;
        let text = MtmdInputText { text: prompt.clone(), add_special: true, parse_special: true };
        let chunks = eyes.tokenize(text, &[&bitmap])?;
        if chunks.total_tokens() + 16 >= CTX as usize {
            return Err(anyhow!("the picture and message are too long for the model"));
        }
        used = chunks.total_tokens();
        pos = chunks.eval_chunks(&mut eyes, &mut ctx, 0, 0, BATCH as i32, true)?;
    }
    for (ci, chunk) in tokens.chunks(BATCH).enumerate().filter(|_| picture.is_none()) {
        batch.clear();
        let last_chunk = (ci + 1) * BATCH >= tokens.len();
        for (i, t) in chunk.iter().enumerate() {
            batch.add(*t, pos, &[0], last_chunk && i + 1 == chunk.len())?;
            pos += 1;
        }
        ctx.decode(&mut batch)?;
    }

    let seed = u32::from_str_radix(&crate::pairing_code(), 10).unwrap_or(1);
    let mut sampler = LlamaSampler::chain_simple([
        LlamaSampler::top_p(0.9, 1),
        LlamaSampler::temp(0.7),
        LlamaSampler::dist(seed),
    ]);
    let mut bytes: Vec<u8> = Vec::new();
    let mut sent = 0usize;
    for _ in 0..MAX_NEW.min(CTX as usize - used - 1) {
        // -1 means the last output, wherever the prompt came from
        let tok = sampler.sample(&ctx, -1);
        sampler.accept(tok);
        if vocab.is_eog(tok) {
            break;
        }
        bytes.extend(vocab.token_to_piece(tok, false, None));
        // only emit whole UTF-8 characters
        let valid = match std::str::from_utf8(&bytes) {
            Ok(s) => s.len(),
            // a byte that can never be valid must not stall the stream
            Err(e) if e.error_len().is_some() => bytes.len(),
            Err(e) => e.valid_up_to(),
        };
        if valid > sent {
            on_token(&String::from_utf8_lossy(&bytes[sent..valid]));
            sent = valid;
        }
        batch.clear();
        batch.add(tok, pos, &[0], true)?;
        pos += 1;
        ctx.decode(&mut batch)?;
    }
    Ok(strip_think(&String::from_utf8_lossy(&bytes)))
}

#[cfg(test)]
mod tests {
    #[test]
    fn think() {
        assert_eq!(super::strip_think("<think>hm</think>\n Hi"), "Hi");
        assert_eq!(super::strip_think("Hi"), "Hi");
    }
}

#[cfg(all(test, feature = "llm"))]
mod model_tests {
    /// ORION_TEST_GGUF=path cargo test -p orion-core runs_a_model -- --ignored
    #[tokio::test]
    #[ignore]
    async fn runs_a_model() {
        let path = std::env::var("ORION_TEST_GGUF").expect("set ORION_TEST_GGUF").into();
        let pieces = std::sync::Arc::new(std::sync::Mutex::new(0usize));
        let p2 = pieces.clone();
        let engine = super::Engine::default();
        let turns = vec![("user".to_string(), "hello".to_string())];
        let out = engine.chat(path, turns, None, move |_| *p2.lock().unwrap() += 1).await.unwrap();
        println!("{} chars, {} pieces", out.chars().count(), pieces.lock().unwrap());
        assert!(*pieces.lock().unwrap() > 0);
    }
}
