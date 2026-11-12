// Tiered AI client: PHP proxy (Ollama -> cloud) -> direct local Ollama -> null (caller uses deterministic fallback).
import { storage } from './storage.js';

let fails = 0, coolUntil = 0, inflight = 0;
const cache = new Map();

export const ai = {
  get status() { return storage.aiTier; },
  get available() { return storage.aiTier !== 'Fallback Mode' && performance.now() > coolUntil; },
  /**
   * chat({system, messages:[{role,content}], json:false, max_tokens:160, cacheKey}) -> {text, tier} | null
   * Always resolves; null means "use your fallback".
   */
  async chat({ system = '', messages = [], json = false, max_tokens = 160, cacheKey = null, timeout = 7000 } = {}) {
    if (!ai.available || inflight >= 2) return null;
    if (cacheKey && cache.has(cacheKey)) return cache.get(cacheKey);
    inflight++;
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    try {
      let res = null;
      if (storage.php) {
        const r = await fetch('api/ai.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ system, messages, json, max_tokens }) });
        const j = await r.json();
        if (j && j.ok && j.text) res = { text: String(j.text).trim(), tier: j.tier };
      } else if (storage.directOllama && storage.ollamaModel) {
        const r = await fetch('http://localhost:11434/api/chat', { method: 'POST', signal: ctl.signal, body: JSON.stringify({ model: storage.ollamaModel, stream: false, format: json ? 'json' : undefined, options: { num_predict: max_tokens }, messages: [{ role: 'system', content: system }, ...messages] }) });
        const j = await r.json();
        if (j && j.message && j.message.content) res = { text: j.message.content.trim(), tier: 'ollama' };
      }
      if (res) { fails = 0; if (cacheKey) cache.set(cacheKey, res); return res; }
      throw new Error('empty');
    } catch {
      if (++fails >= 3) { coolUntil = performance.now() + 60000; fails = 0; }
      return null;
    } finally { clearTimeout(t); inflight--; }
  },
  /** Parse a JSON object out of model text, tolerant of fences/prose. */
  parseJSON(text) {
    if (!text) return null;
    const m = text.match(/\{[\s\S]*\}/); if (!m) return null;
    try { return JSON.parse(m[0]); } catch { return null; }
  },
};
