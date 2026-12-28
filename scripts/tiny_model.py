"""Write a tiny random-weight Qwen2 GGUF (~1 MB). It talks nonsense; it only
proves that loading, the chat template, decoding and streaming work."""
import sys
import numpy as np, gguf  # pip install gguf

def byte_chars():
    keep = list(range(33, 127)) + list(range(161, 173)) + list(range(174, 256))
    cs, n = keep[:], 0
    for b in range(256):
        if b not in keep:
            keep.append(b); cs.append(256 + n); n += 1
    return [chr(c) for _, c in sorted(zip(keep, cs))]

tokens = byte_chars() + ['<|im_start|>', '<|im_end|>']
V, E, L, H = len(tokens), 32, 2, 4
w = gguf.GGUFWriter(sys.argv[1], 'qwen2')
w.add_context_length(4096); w.add_embedding_length(E); w.add_block_count(L)
w.add_feed_forward_length(64); w.add_head_count(H); w.add_head_count_kv(H)
w.add_layer_norm_rms_eps(1e-6)
w.add_tokenizer_model('gpt2'); w.add_tokenizer_pre('default')
w.add_token_list(tokens); w.add_token_types([1] * 256 + [3, 3]); w.add_token_merges(['a b'])
w.add_eos_token_id(V - 1)
w.add_chat_template("{% for m in messages %}<|im_start|>{{ m.role }}\n{{ m.content }}<|im_end|>\n{% endfor %}{% if add_generation_prompt %}<|im_start|>assistant\n{% endif %}")
rng = np.random.default_rng(1)
t = lambda n, *s: w.add_tensor(n, (rng.standard_normal(s) * 0.02).astype(np.float32))
one = lambda n: w.add_tensor(n, np.ones(E, np.float32))
zero = lambda n: w.add_tensor(n, np.zeros(E, np.float32))
t('token_embd.weight', V, E)
for i in range(L):
    p = f'blk.{i}.'
    one(p + 'attn_norm.weight'); one(p + 'ffn_norm.weight')
    for k in 'qkv':
        t(p + f'attn_{k}.weight', E, E); zero(p + f'attn_{k}.bias')
    t(p + 'attn_output.weight', E, E)
    t(p + 'ffn_gate.weight', 64, E); t(p + 'ffn_up.weight', 64, E); t(p + 'ffn_down.weight', E, 64)
one('output_norm.weight'); t('output.weight', V, E)
w.write_header_to_file(); w.write_kv_data_to_file(); w.write_tensors_to_file(); w.close()
