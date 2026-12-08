/* Naz Voice Studio — browser UI logic (multi-provider).
 *
 * Pick a provider -> pick a model -> paste the key -> it connects itself:
 * the key is tested and the live voice list is fetched from the provider's
 * API. Keys are stored ONLY in this browser's localStorage and sent ONLY
 * to the provider's own API (or, for proxy-only providers, to the local
 * server.py on localhost, which forwards them). Keys are never logged,
 * never displayed, and never sent anywhere else.
 *
 * Provider/model definitions live in providers.json; the browser loads the
 * generated copy providers-data.js (file:// pages cannot fetch local JSON).
 * To add or update a provider, edit providers.json and run:
 *   python3 tools/sync-providers-data.js
 *
 * Every provider returns raw PCM (s16le, mono) — we request PCM formats
 * everywhere, so no audio decoding is needed. Sample rate differs per
 * provider (see provider.tts.sampleRate in providers.json).
 */
"use strict";

/* PROVIDERS is defined by providers-data.js, loaded before this file. */
const PROVIDER_MAP = {};
for (const p of (typeof PROVIDERS !== "undefined" ? PROVIDERS.providers : [])) {
  PROVIDER_MAP[p.id] = p;
}
const LS_PREFIX = "naz-voice-studio:";

/* ---------- storage ---------- */
function lsGet(k, fallback) {
  try { const v = localStorage.getItem(LS_PREFIX + k); return v === null ? fallback : v; }
  catch (e) { return fallback; }
}
function lsSet(k, v) { try { localStorage.setItem(LS_PREFIX + k, v); } catch (e) { /* private mode */ } }
function lsDel(k) { try { localStorage.removeItem(LS_PREFIX + k); } catch (e) { /* ignore */ } }
function lsGetJson(k, fallback) {
  try { const v = lsGet(k, null); return v === null ? fallback : JSON.parse(v); }
  catch (e) { return fallback; }
}
function lsSetJson(k, v) { lsSet(k, JSON.stringify(v)); }

const $ = (id) => document.getElementById(id);
const els = {};
["provider-grid", "connect-panel", "model", "model-hint", "region-field", "region",
 "api-key", "toggle-key", "connect", "forget-key", "key-status", "key-help",
 "proxy-banner", "proxy-banner-text", "proxy-command", "copy-proxy-command",
 "retry-proxy", "proxy-status", "use-our-voice", "use-short-voice", "our-voice-status",
 "narration-text", "char-count", "chunk-estimate", "preview-chunks",
 "clear-text", "chunk-preview", "voice-section-note", "voice-area",
 "voice", "voice-hint", "voice-search", "custom-voices-note", "custom-voice",
 "voice-source", "refresh-voices", "voice-settings-name", "voice-badge",
 "voice-settings-desc", "style-preset-field", "style-preset",
 "dynamic-settings", "settings-preview", "settings-preview-hint",
 "reset-voice", "reset-all-voices", "max-chars", "max-chars-hint", "gap",
 "generate-note", "generate", "stop", "status", "chunk-list",
 "download-row", "download-combined", "total-duration"
].forEach((id) => { els[id.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = $(id); });

/* ---------- state ---------- */
const state = {
  providerId: lsGet("provider", "gemini"),
  modelId: null,          // resolved per provider below
  voices: [],             // normalized voices for current provider+model
  liveVoices: false,
  connected: false,
  voiceName: null,
  voiceObj: null,
  proxyUp: null,          // null = unknown, true/false
  connecting: false,
};
let abortRequested = false;
let combinedPcm = null;   // Uint8Array of all chunks + gaps, for download
let combinedSampleRate = 24000;

/* ---------- per-voice settings (per provider, per voice) ----------
 * Overrides live in localStorage under "voice-settings", keyed
 * "<providerId>:<voiceName>". Defaults come from providers.json:
 * the bundled voice entry's own fields, falling back to the provider's
 * settings schema defaults. Switching voices loads that voice's settings;
 * edits never touch another voice's (or provider's) settings.
 * (Older versions stored a flat {voiceName: {...}} object — that is the
 * Gemini section, migrated on load.) */
function loadVoiceOverrides() {
  const raw = lsGetJson("voice-settings", {});
  if (!raw || typeof raw !== "object") return {};
  const keys = Object.keys(raw);
  if (keys.length > 0 && !keys.some((k) => PROVIDER_MAP[k])) {
    return { gemini: raw }; // legacy flat format = Gemini voices
  }
  return raw;
}
let voiceOverrides = loadVoiceOverrides();
function saveVoiceOverrides() { lsSetJson("voice-settings", voiceOverrides); }

function settingSchemaDefault(provider, setting) {
  if (setting.default !== undefined) return setting.default;
  if (setting.type === "select") return setting.options && setting.options.length ? setting.options[0][0] : "";
  if (setting.type === "slider") return (setting.min + setting.max) / 2;
  if (setting.type === "boolean") return false;
  return "";
}
function voiceDefaults(providerId, voiceName) {
  const provider = PROVIDER_MAP[providerId];
  const out = {};
  if (provider) {
    for (const s of provider.settings || []) out[s.key] = settingSchemaDefault(provider, s);
    const bundled = (provider.bundledVoices || []).find((v) => v.name === voiceName);
    if (bundled) {
      for (const k of Object.keys(bundled)) {
        if (k in out) out[k] = bundled[k];
      }
    }
  }
  return out;
}
function settingsKey(providerId, voiceName) { return providerId + ":" + voiceName; }
function getVoiceSettings(providerId, voiceName) {
  const def = voiceDefaults(providerId, voiceName);
  const over = (voiceOverrides[providerId] || {})[voiceName] || {};
  return Object.assign({}, def, over);
}
function setVoiceSettings(providerId, voiceName, patch) {
  if (!voiceOverrides[providerId]) voiceOverrides[providerId] = {};
  voiceOverrides[providerId][voiceName] = Object.assign({}, getVoiceSettings(providerId, voiceName), patch);
  saveVoiceOverrides();
}
function resetVoiceSettings(providerId, voiceName) {
  if (voiceOverrides[providerId]) { delete voiceOverrides[providerId][voiceName]; saveVoiceOverrides(); }
}
function resetProviderVoices(providerId) {
  delete voiceOverrides[providerId];
  saveVoiceOverrides();
}
function isCustomized(providerId, voiceName) {
  return Boolean(voiceOverrides[providerId] && voiceOverrides[providerId][voiceName]);
}
function customizedVoices(providerId) {
  return voiceOverrides[providerId] ? Object.keys(voiceOverrides[providerId]) : [];
}

/* ---------- Gemini style composition (kept from the Gemini-only UI) ---------- */
const STYLES = {
  documentary: "natural human documentary narration, middle-aged male voice, deep and resonant, draw out the important and emotional words slightly, gentle elongation, speak the rest at a natural pace, varied rhythm, expressive intonation, a slight weight in the voice",
  shorts: "Brisk, fast-paced documentary narration — speak noticeably quicker than a slow documentary pace, energetic and clear, short pauses only",
  calm: "calm, slow, warm documentary narration, measured pace, gentle emphasis, low energy",
  "ai-studio": "commanding, rich vocal modulation, dramatic pauses",
  plain: "",
  energetic: "speak fast, excited, high energy, lively",
  solemn: "speak very slowly, solemn, low energy, long pauses",
  custom: "",
};
const PACE_OPTIONS = [
  ["very-slow", "Very slow"], ["slow", "Slow"], ["natural", "Natural"],
  ["fast", "Fast"], ["very-fast", "Very fast"],
];
const PACE_PHRASES = {
  "very-slow": "speak very slowly, with long pauses",
  "slow": "speak slowly, with a measured pace",
  "natural": "",
  "fast": "speak briskly, at a lively pace",
  "very-fast": "speak quickly, at a fast energetic pace",
};
function composeStyle(settings) {
  let out = (settings.style || "").trim();
  const phrase = PACE_PHRASES[settings.pace || "natural"] || "";
  if (phrase) out = out ? out + ", " + phrase : phrase;
  const tone = (settings.tone || "").trim();
  if (tone) out = out ? out + ". " + tone : tone;
  return out;
}

/* ---------- text splitting: never mid-sentence (mirrors the CLI) ---------- */
function splitBlocks(text, maxChars) {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length === 0) paragraphs.push(text.trim());
  const units = [];
  for (const para of paragraphs) {
    const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1) units.push(...lines); else units.push(para);
  }
  const blocks = [];
  let current = "";
  for (const unit of units) {
    if (current.length + unit.length + 1 <= maxChars) {
      current = (current + " " + unit).trim();
      continue;
    }
    if (current) blocks.push(current);
    if (unit.length <= maxChars) { current = unit; continue; }
    // One long unit: split at sentence ends (। . ? !).
    current = "";
    for (const piece of unit.split(/([।.!?])\s+/)) {
      if (!piece.trim()) continue;
      const candidate = (current + " " + piece).trim();
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        if (current) blocks.push(current);
        current = piece.trim();
      }
    }
    if (current) { blocks.push(current); current = ""; }
  }
  if (current) blocks.push(current);
  return blocks;
}

/* ---------- audio helpers ---------- */
function base64ToBytes(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function bytesToBase64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
// Build a mono 16-bit PCM WAV blob from raw s16le bytes.
function pcmToWavBlob(pcmBytes, sampleRate) {
  const buffer = new ArrayBuffer(44 + pcmBytes.length);
  const v = new DataView(buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, "RIFF");
  v.setUint32(4, 36 + pcmBytes.length, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  v.setUint32(16, 16, true);          // subchunk size
  v.setUint16(20, 1, true);           // PCM
  v.setUint16(22, 1, true);           // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // byte rate
  v.setUint16(32, 2, true);           // block align
  v.setUint16(34, 16, true);          // bits per sample
  writeStr(36, "data");
  v.setUint32(40, pcmBytes.length, true);
  new Uint8Array(buffer, 44).set(pcmBytes);
  return new Blob([buffer], { type: "audio/wav" });
}
function silenceBytes(seconds, sampleRate) {
  return new Uint8Array(Math.round(sampleRate * seconds) * 2); // zeros = silence
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function xmlEscape(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/* ---------- request layer: direct vs local proxy ---------- */
class ApiError extends Error {
  constructor(status, detail) { super("HTTP " + status + ": " + detail); this.status = status; this.detail = detail; }
}

function providerBaseUrl(provider, region) {
  return (provider.baseUrl || "").replace("{region}", region || "");
}
function applyAuth(provider, url, headers, key) {
  const auth = provider.auth || {};
  if (auth.type === "query") {
    const sep = url.includes("?") ? "&" : "?";
    url = url + sep + encodeURIComponent(auth.param || "key") + "=" + encodeURIComponent(key);
  } else if (auth.type === "header") {
    headers[auth.header] = (auth.prefix || "") + key;
  }
  return url;
}

/* One call to a provider. opts: {method, path, body (string|object|null),
 * extraHeaders, key, region, expectJson}. Returns {status, ok, json, bytes, contentType}.
 * Proxy-only providers go through the local server (server.py /api/proxy);
 * the key travels to localhost only, and the server forwards it. */
async function providerRequest(provider, opts) {
  const key = opts.key;
  const region = opts.region || "";
  if (provider.cors === "proxy") {
    return proxyRequest(provider, opts);
  }
  const url0 = providerBaseUrl(provider, region) + opts.path;
  const headers = Object.assign({}, opts.extraHeaders || {});
  const url = applyAuth(provider, url0, headers, key);
  let body = null;
  if (opts.body !== undefined && opts.body !== null) {
    body = typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body);
    if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
  }
  let res;
  try {
    res = await fetch(url, { method: opts.method || "GET", headers, body });
  } catch (e) {
    throw new TypeError("Network error reaching " + provider.name + ": " + e.message);
  }
  return readProviderResponse(res);
}

async function readProviderResponse(res) {
  const contentType = res.headers.get("Content-Type") || "";
  if (contentType.includes("application/json")) {
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* keep raw text */ }
    return { status: res.status, ok: res.ok, json, text, contentType, bytes: null };
  }
  const buf = await res.arrayBuffer();
  return { status: res.status, ok: res.ok, json: null, text: null, contentType, bytes: new Uint8Array(buf) };
}

async function proxyRequest(provider, opts) {
  const payload = {
    provider: provider.id,
    method: opts.method || "GET",
    path: opts.path,
    headers: opts.extraHeaders || {},
    body: opts.body === undefined || opts.body === null ? null
      : (typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body)),
  };
  const headers = { "Content-Type": "application/json", "X-Api-Key": opts.key || "" };
  if (opts.region) headers["X-Api-Region"] = opts.region;
  let res;
  try {
    res = await fetch("/api/proxy", { method: "POST", headers, body: JSON.stringify(payload) });
  } catch (e) {
    throw new TypeError("Local server not reachable — run: python3 server.py");
  }
  if (res.status === 404) throw new TypeError("Local server is too old for /api/proxy — restart server.py");
  const contentType = res.headers.get("Content-Type") || "";
  if (contentType.includes("application/json")) {
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* keep raw */ }
    return { status: res.status, ok: res.ok, json, text, contentType, bytes: null };
  }
  const buf = await res.arrayBuffer();
  return { status: res.status, ok: res.ok, json: null, text: null, contentType, bytes: new Uint8Array(buf) };
}

/* Is the local server up? (Only needed for proxy-only providers.) */
async function checkProxy() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("/api/ping", { signal: ctrl.signal });
    clearTimeout(timer);
    state.proxyUp = res.ok;
  } catch (e) {
    state.proxyUp = false;
  }
  return state.proxyUp;
}

function providerError(provider, resp, fallback) {
  const detail = (resp.text || (resp.json && (resp.json.error || resp.json.message || resp.json.detail || "")) || "").toString();
  const short = detail.slice(0, 300);
  if (resp.status === 401 || resp.status === 403) {
    return new ApiError(resp.status, "Key rejected — check the " + provider.name + " key" +
      (provider.id === "azure" ? " and region" : "") + (short ? ". " + short : ""));
  }
  if (resp.status === 402) {
    return new ApiError(402, "Payment required — this voice/model is not on the free tier. " + short);
  }
  if (resp.status === 429) {
    return new ApiError(429, "Rate/quota limit hit. " + short);
  }
  if (resp.status === 400) {
    return new ApiError(400, "Bad request — " + (short || "check the model and voice."));
  }
  return new ApiError(resp.status, short || fallback || ("HTTP " + resp.status));
}

/* ---------- voice lists: live fetch with bundled fallback ---------- */
function bundledVoices(provider, modelId) {
  return (provider.bundledVoices || [])
    .filter((v) => !v.models || !modelId || v.models.includes(modelId))
    .map((v) => ({
      id: v.voice_id || v.name,
      name: v.name,
      description: v.description || "",
      locale: v.locale || "",
      models: v.models || null,
      styles: null,
      live: false,
    }));
}

function normalizeVoices(provider, data) {
  const out = [];
  if (provider.id === "elevenlabs") {
    const list = (data && data.voices) || [];
    for (const v of list) {
      out.push({
        id: v.voice_id, name: v.name,
        description: [v.category, (v.labels || {}).accent, (v.labels || {}).gender].filter(Boolean).join(" · "),
        locale: "", models: null, styles: null, live: true,
      });
    }
  } else if (provider.id === "fish") {
    const list = Array.isArray(data) ? data : (data && data.items) || [];
    for (const v of list) {
      out.push({
        id: v._id, name: v.title || v._id,
        description: ((v.languages || []).join(", ") || "Fish voice"),
        locale: "", models: null, styles: null, live: true,
      });
    }
  } else if (provider.id === "murf") {
    const list = Array.isArray(data) ? data : [];
    for (const v of list) {
      out.push({
        id: v.voiceId, name: v.displayName || v.voiceId,
        description: [v.gender, v.locale].filter(Boolean).join(" · "),
        locale: v.locale || "", models: null, styles: null, live: true,
      });
    }
  } else if (provider.id === "speechify") {
    const list = (data && data.voices) || [];
    for (const v of list) {
      out.push({
        id: v.id, name: v.display_name || v.name || v.id,
        description: [v.gender, v.locale].filter(Boolean).join(" · "),
        locale: v.locale || "", models: null, styles: null, live: true,
      });
    }
  } else if (provider.id === "azure") {
    const list = Array.isArray(data) ? data : [];
    for (const v of list) {
      out.push({
        id: v.ShortName, name: v.DisplayName || v.ShortName,
        description: [v.Locale, v.Gender].filter(Boolean).join(" · "),
        locale: v.Locale || "", models: null,
        styles: v.StyleList || null, live: true,
      });
    }
  }
  return out;
}

async function fetchLiveVoices(provider, key, region, modelId) {
  const ep = provider.voicesEndpoint || {};
  if (!ep.path) return null; // no list endpoint — bundled catalog only (Gemini)
  let path = ep.path;
  if (provider.id === "murf") path = "/v1/speech/voices?model=" + encodeURIComponent(modelId);
  if (provider.id === "fish") path = "/model?page_size=100";
  const resp = await providerRequest(provider, { method: ep.method || "GET", path, key, region });
  if (!resp.ok) throw providerError(provider, resp, "Could not fetch the voice list");
  return normalizeVoices(provider, resp.json);
}

/* ---------- synthesis: one adapter per provider ----------
 * Each returns {pcm: Uint8Array, sampleRate}. All request raw PCM
 * (s16le, mono) so the bytes can be combined directly. */
async function synthesizeBlock(text, ctx) {
  const { provider, model, voice, settings, key, region } = ctx;
  switch (provider.id) {
    case "gemini": return synthesizeGemini(text, ctx);
    case "elevenlabs": return synthesizeElevenLabs(text, ctx);
    case "fish": return synthesizeFish(text, ctx);
    case "murf": return synthesizeMurf(text, ctx);
    case "speechify": return synthesizeSpeechify(text, ctx);
    case "azure": return synthesizeAzure(text, ctx);
    default: throw new Error("Unknown provider: " + provider.id);
  }
}
function sampleRateOf(provider) {
  return (provider.tts && provider.tts.sampleRate) || 24000;
}

/* Gemini — the proven contract (POST /v1beta/interactions, model in body).
 * Response: steps[] (type "model_output") -> content[] (type "audio") ->
 * data = base64 PCM s16le 24 kHz mono. */
async function synthesizeGemini(text, ctx) {
  const { provider, model, voice, settings, key } = ctx;
  const style = composeStyle(settings);
  const textObj = { type: "text", text };
  if (style) textObj.annotations = [{ type: "speech_metadata", style }];
  const body = {
    model,
    input: [{ type: "user_input", content: [textObj] }],
    response_format: { type: "audio" },
    generation_config: { speech_config: [{ voice: voice.id }] },
  };
  const resp = await providerRequest(provider, { method: "POST", path: "/v1beta/interactions", body, key });
  if (!resp.ok) throw providerError(provider, resp);
  let b64 = null;
  for (const step of (resp.json && resp.json.steps) || []) {
    if (step.type === "model_output") {
      for (const part of step.content || []) {
        if (part.type === "audio" && part.data) b64 = part.data;
      }
    }
  }
  if (!b64) throw new Error("No audio in the Gemini response");
  return { pcm: base64ToBytes(b64), sampleRate: sampleRateOf(provider) };
}

/* ElevenLabs — POST /v1/text-to-speech/{voice_id}?output_format=pcm_24000,
 * header xi-api-key. v4 models accept ONLY stability + similarity_boost;
 * style/speed are v2/v3 only. language_code is v3/v4 only. */
async function synthesizeElevenLabs(text, ctx) {
  const { provider, model, voice, settings, key } = ctx;
  const v4 = model === "eleven_v4" || model === "eleven_v4_turbo";
  const voiceSettings = {
    stability: Number(settings.stability ?? 0.5),
    similarity_boost: Number(settings.similarity_boost ?? 0.75),
  };
  if (!v4) {
    voiceSettings.style = Number(settings.style ?? 0);
    voiceSettings.speed = Number(settings.speed ?? 1);
    if (model === "eleven_multilingual_v2" && settings.use_speaker_boost !== undefined) {
      voiceSettings.use_speaker_boost = Boolean(settings.use_speaker_boost);
    }
  }
  const body = { text, model_id: model, voice_settings: voiceSettings };
  if (!v4 || model === "eleven_v3") {
    if (settings.language_code) body.language_code = settings.language_code;
  }
  const path = "/v1/text-to-speech/" + encodeURIComponent(voice.id) + "?output_format=pcm_24000";
  const resp = await providerRequest(provider, { method: "POST", path, body, key });
  if (!resp.ok) throw providerError(provider, resp);
  if (!resp.bytes || resp.bytes.length === 0) throw new Error("Empty audio from ElevenLabs");
  return { pcm: resp.bytes, sampleRate: sampleRateOf(provider) };
}

/* Fish Audio — POST /v1/tts, model sent as an HTTP header, Bearer auth.
 * Always via the local proxy (browser calls not verified). */
async function synthesizeFish(text, ctx) {
  const { provider, model, voice, settings, key } = ctx;
  const body = {
    text,
    reference_id: voice.id,
    format: "pcm",
    sample_rate: 44100,
    prosody: { speed: Number(settings.speed ?? 1) },
    temperature: Number(settings.temperature ?? 0.7),
    normalize: settings.normalize !== false,
  };
  const freeModel = model === "s3-pro-free";
  if (!freeModel && settings.latency) body.latency = settings.latency;
  const resp = await providerRequest(provider, {
    method: "POST", path: "/v1/tts", body, key,
    extraHeaders: { model },
  });
  if (!resp.ok) throw providerError(provider, resp);
  if (!resp.bytes || resp.bytes.length === 0) throw new Error("Empty audio from Fish Audio");
  return { pcm: resp.bytes, sampleRate: sampleRateOf(provider) };
}

/* Murf — POST /v1/speech/generate, header api-key. Format PCM, 24 kHz,
 * encodeAsBase64 true -> encodedAudio is base64 PCM. If the API returns
 * only an audioFile URL, fetch it (and strip a WAV header if present). */
async function synthesizeMurf(text, ctx) {
  const { provider, model, voice, settings, key } = ctx;
  const style = model === "gen3"
    ? ((settings.style_custom || "").trim() || settings.style || "Conversational")
    : "Conversational";
  const body = {
    text,
    voiceId: voice.id,
    locale: voice.locale || "en-US",
    modelVersion: model === "falcon-2.1" ? "FALCON" : "GEN3",
    format: "PCM",
    sampleRate: 24000,
    encodeAsBase64: true,
    rate: Number(settings.rate ?? 0),
    pitch: Number(settings.pitch ?? 0),
    volumeOffset: Number(settings.volume ?? 0),
    style,
  };
  const resp = await providerRequest(provider, { method: "POST", path: "/v1/speech/generate", body, key });
  if (!resp.ok) throw providerError(provider, resp);
  const json = resp.json || {};
  if (json.encodedAudio) return { pcm: base64ToBytes(json.encodedAudio), sampleRate: sampleRateOf(provider) };
  if (json.audioFile) {
    const fileRes = await fetch(json.audioFile);
    if (!fileRes.ok) throw new Error("Murf returned a file URL that could not be downloaded");
    let bytes = new Uint8Array(await fileRes.arrayBuffer());
    if (bytes.length > 44 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70) {
      // RIFF/WAV container: find the "data" chunk and use its payload.
      const view = new DataView(bytes.buffer);
      let off = 12;
      while (off + 8 <= bytes.length) {
        const id = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
        const size = view.getUint32(off + 4, true);
        if (id === "data") { bytes = bytes.slice(off + 8, off + 8 + size); break; }
        off += 8 + size + (size % 2);
      }
    }
    return { pcm: bytes, sampleRate: sampleRateOf(provider) };
  }
  throw new Error("No audio in the Murf response");
}

/* Speechify — POST /v1/audio/speech, Bearer auth, output_format pcm_24000
 * -> audio_data is base64 PCM. Speed/pitch go in as SSML <prosody>; plain
 * text is sent as-is when they are at their defaults. */
async function synthesizeSpeechify(text, ctx) {
  const { provider, model, voice, settings, key } = ctx;
  const rate = settings.rate || "medium";
  const pitch = Number(settings.pitch ?? 0);
  let input = text;
  if (rate !== "medium" || pitch !== 0) {
    const pitchAttr = pitch !== 0 ? ' pitch="' + (pitch > 0 ? "+" : "") + pitch + 'st"' : "";
    input = '<speak><prosody rate="' + rate + '"' + pitchAttr + ">" + xmlEscape(text) + "</prosody></speak>";
  }
  const body = {
    input,
    voice_id: voice.id,
    model,
    output_format: "pcm_24000",
  };
  if (settings.language) body.language = settings.language;
  const resp = await providerRequest(provider, { method: "POST", path: "/v1/audio/speech", body, key });
  if (!resp.ok) throw providerError(provider, resp);
  const json = resp.json || {};
  if (!json.audio_data) throw new Error("No audio in the Speechify response");
  return { pcm: base64ToBytes(json.audio_data), sampleRate: sampleRateOf(provider) };
}

/* Azure — POST /cognitiveservices/v1 (SSML), always via the local proxy
 * (REST synthesis from a browser is not documented). Header
 * X-Microsoft-OutputFormat: raw-24khz-16bit-mono-pcm -> raw PCM bytes. */
async function synthesizeAzure(text, ctx) {
  const { provider, model, voice, settings, key, region } = ctx;
  const rate = Number(settings.rate ?? 0);
  const pitch = Number(settings.pitch ?? 0);
  const style = (settings.style || "").trim();
  const locale = voice.locale || "bn-BD";
  let inner = '<prosody rate="' + (rate >= 0 ? "+" : "") + rate + '%" pitch="' +
    (pitch >= 0 ? "+" : "") + pitch + 'st">' + xmlEscape(text) + "</prosody>";
  if (style) {
    inner = '<mstts:express-as style="' + xmlEscape(style) + '">' + inner + "</mstts:express-as>";
  }
  const ssml = "<speak version=\"1.0\" xmlns=\"http://www.w3.org/2001/10/synthesis\"" +
    (style ? " xmlns:mstts=\"http://www.w3.org/2001/mstts\"" : "") +
    " xml:lang=\"" + locale + "\"><voice name=\"" + xmlEscape(voice.id) + "\">" +
    inner + "</voice></speak>";
  const resp = await providerRequest(provider, {
    method: "POST", path: "/cognitiveservices/v1", body: ssml, key, region,
    extraHeaders: {
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "raw-24khz-16bit-mono-pcm",
    },
  });
  if (!resp.ok) throw providerError(provider, resp);
  if (!resp.bytes || resp.bytes.length === 0) throw new Error("Empty audio from Azure Speech");
  return { pcm: resp.bytes, sampleRate: sampleRateOf(provider) };
}

/* ---------- UI: provider cards ---------- */
function savedKeys() { return lsGetJson("keys", {}); }
function saveKeys(map) { lsSetJson("keys", map); }
function savedKeyFor(pid) { return (savedKeys()[pid] || ""); }
function savedRegionFor(pid) { return lsGet("region:" + pid, ""); }
function savedModelFor(provider) { return lsGet("model:" + provider.id, provider.defaultModel); }
function savedVoiceFor(pid) { return lsGet("voice:" + pid, ""); }

function renderProviderCards() {
  const grid = els.providerGrid;
  grid.innerHTML = "";
  const keys = savedKeys();
  for (const p of PROVIDERS.providers) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "provider-card" + (p.id === state.providerId ? " selected" : "");
    card.setAttribute("role", "radio");
    card.setAttribute("aria-checked", p.id === state.providerId ? "true" : "false");
    const connected = Boolean(keys[p.id]);
    const needsServer = p.cors === "proxy";
    card.innerHTML =
      '<span class="provider-name">' + escapeHtml(p.name) + "</span>" +
      '<span class="provider-tagline">' + escapeHtml(p.tagline) + "</span>" +
      '<span class="provider-free">' + escapeHtml(p.freeTier) + "</span>" +
      '<span class="provider-badges">' +
        (connected ? '<span class="badge badge-ok">Connected</span>' : '<span class="badge">Needs API key</span>') +
        (needsServer ? '<span class="badge badge-server">Needs local server</span>' : "") +
      "</span>";
    card.addEventListener("click", () => selectProvider(p.id));
    grid.appendChild(card);
  }
}
function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* ---------- UI: connect panel ---------- */
function currentProvider() { return PROVIDER_MAP[state.providerId]; }
function currentModel() {
  const p = currentProvider();
  return (p.models || []).find((m) => m.id === state.modelId) || (p.models || [])[0] || null;
}

function selectProvider(pid) {
  state.providerId = pid;
  lsSet("provider", pid);
  const provider = currentProvider();
  state.modelId = savedModelFor(provider);
  state.connected = false;
  state.voices = [];
  state.liveVoices = false;
  state.voiceName = null;
  state.voiceObj = null;
  els.connectPanel.hidden = false;
  els.voiceArea.hidden = true;
  els.generate.disabled = true;
  renderProviderCards();
  renderConnectPanel();
  updateGenerateNote();
  // Auto-connect when a key is already saved for this provider.
  const key = savedKeyFor(pid);
  if (key) { els.apiKey.value = key; connect(true); }
}

/* ---------- Our Voice: one-click Ludo (the channel's saved voice) ----------
 * Two presets, same voice (Gemini + gemini-3.8-flash-tts + Ludo) — only the
 * style differs. Both pin Ludo's style explicitly, so clicking one preset
 * after the other always lands on that preset's style (a Short click must
 * not survive a later Ludo click, and vice versa). Pace stays "natural"
 * for both, so the style actually sent is exactly the text shown in the
 * card — no pace phrase appended. */
const OUR_VOICE = { providerId: "gemini", modelId: "gemini-3.8-flash-tts", voiceName: "Ludo" };
function applyOurVoice(styleKey, statusText) {
  // Remember the choice first: selectProvider reads these back.
  lsSet("voice:" + OUR_VOICE.providerId, OUR_VOICE.voiceName);
  lsSet("model:" + OUR_VOICE.providerId, OUR_VOICE.modelId);
  selectProvider(OUR_VOICE.providerId);
  state.modelId = OUR_VOICE.modelId;
  renderConnectPanel();
  setVoiceSettings(OUR_VOICE.providerId, OUR_VOICE.voiceName, { style: STYLES[styleKey], pace: "natural" });
  if (!state.connected) {
    // Show the bundled voices right away, so Ludo is visible even before
    // a key is connected. A saved key auto-connects inside selectProvider
    // and replaces this with the live list (Ludo stays selected).
    state.voices = bundledVoices(currentProvider(), state.modelId);
    state.liveVoices = false;
    renderVoiceArea();
    els.voiceSectionNote.textContent = currentProvider().name + " — " + state.voices.length +
      " voices (bundled list). Ludo is selected — paste your key above and Connect to fetch the live list.";
    els.voiceSource.textContent = "Bundled list — connect your key above to fetch the live list.";
    els.generate.disabled = true;
    els.ourVoiceStatus.textContent = statusText + " — উপরে Gemini key পেস্ট করে Connect চাপো, তারপর নিচে লেখা দিয়ে Generate চাপো।";
  } else {
    refreshVoicePanel();
    els.ourVoiceStatus.textContent = statusText + " — নিচে লেখা পেস্ট করে Generate চাপো।";
  }
  els.narrationText.scrollIntoView({ behavior: "smooth", block: "center" });
  els.narrationText.focus({ preventScroll: true });
}
function useOurVoice() { applyOurVoice("documentary", "Ludo (লং) বসানো হয়েছে"); }
function useShortVoice() { applyOurVoice("shorts", "শর্ট ভয়েস বসানো হয়েছে"); }

function renderConnectPanel() {
  const provider = currentProvider();
  const model = currentModel();  // Model dropdown
  els.model.innerHTML = "";
  for (const m of provider.models || []) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.label;
    els.model.appendChild(opt);
  }
  els.model.value = model ? model.id : "";
  updateModelHint();
  // Region (Azure only)
  const extra = provider.extraFields || [];
  const regionField = extra.find((f) => f.key === "region");
  if (regionField) {
    els.regionField.hidden = false;
    els.region.innerHTML = "";
    for (const [val, label] of regionField.options) {
      const opt = document.createElement("option");
      opt.value = val; opt.textContent = label;
      els.region.appendChild(opt);
    }
    els.region.value = savedRegionFor(provider.id) || regionField.options[0][0];
  } else {
    els.regionField.hidden = true;
  }
  // Key input
  els.apiKey.placeholder = "Paste your " + provider.name + " key here";
  els.apiKey.value = savedKeyFor(provider.id);
  els.keyHelp.innerHTML = escapeHtml(provider.keyHelp || "") +
    ' <a href="' + escapeHtml(provider.keyUrl) + '" target="_blank" rel="noopener">Get a key →</a>';
  refreshKeyStatus();
  // Max-chars cap follows the model
  if (model) {
    els.maxChars.max = String(model.maxChars);
    els.maxCharsHint.textContent = "Long text is split at sentence ends, never mid-sentence. " +
      "This model allows up to " + model.maxChars.toLocaleString() + " characters per call.";
    if (maxChars() > model.maxChars) els.maxChars.value = String(model.maxChars);
  }
  updateProxyBanner();
  updateCounts();
}

function updateModelHint() {
  const provider = currentProvider();
  const model = currentModel();
  if (!model) { els.modelHint.textContent = ""; return; }
  els.modelHint.textContent = model.notes || "";
  if (provider.id === "gemini" && model.id === "gemini-2.5-flash-preview-tts") {
    els.modelHint.textContent += " Ludo is not available on 2.5 — pick a 3.8 model for Ludo.";
  }
}

async function updateProxyBanner() {
  const provider = currentProvider();
  if (provider.cors !== "proxy") { els.proxyBanner.hidden = true; return; }
  els.proxyBanner.hidden = false;
  els.proxyBannerText.textContent = provider.corsNote || "This provider needs the local server.";
  if (state.proxyUp === null) await checkProxy();
  els.proxyStatus.textContent = state.proxyUp
    ? "Local server is running."
    : "Local server is not running.";
  els.proxyStatus.className = "proxy-status " + (state.proxyUp ? "ok" : "error");
}

function refreshKeyStatus() {
  const provider = currentProvider();
  const saved = savedKeyFor(provider.id);
  if (state.connected) {
    els.keyStatus.textContent = "Connected to " + provider.name + " — " + state.voices.length +
      (state.liveVoices ? " voices (live list)" : " voices (bundled list)") + ".";
    els.keyStatus.classList.add("saved");
  } else if (saved) {
    els.keyStatus.textContent = "Key saved in this browser (hidden). It is sent only to " + provider.name + ".";
    els.keyStatus.classList.add("saved");
  } else {
    els.keyStatus.textContent = "No key saved for " + provider.name + " yet.";
    els.keyStatus.classList.remove("saved");
  }
}

async function connect(silent) {
  const provider = currentProvider();
  const key = els.apiKey.value.trim();
  const region = els.regionField.hidden ? "" : els.region.value;
  if (!key) {
    if (!silent) { els.keyStatus.textContent = "Paste a key first."; els.keyStatus.classList.remove("saved"); }
    return false;
  }
  if (provider.cors === "proxy") {
    if (state.proxyUp === null) await checkProxy();
    if (!state.proxyUp) {
      els.keyStatus.textContent = "The local server is not running — start it with: python3 server.py";
      els.keyStatus.classList.remove("saved");
      return false;
    }
  }
  state.connecting = true;
  els.connect.disabled = true;
  if (!silent) { els.keyStatus.textContent = "Connecting to " + provider.name + "…"; els.keyStatus.classList.remove("saved"); }
  try {
    // 1) Test the key (and region). A 401/403 or a network error fails
    // the connect outright; any other failure (e.g. a 500 on the voices
    // list) falls back to the bundled voice list instead.
    let keyTestPassed = false;
    const test = provider.connectTest || {};
    if (test.path) {
      try {
        const resp = await providerRequest(provider, { method: test.method || "GET", path: test.path, key, region });
        if (!resp.ok) {
          if (resp.status === 401 || resp.status === 403) throw providerError(provider, resp, "Could not connect");
          throw new Error("soft-fail");
        }
        keyTestPassed = true;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) throw err;
        if (err instanceof TypeError) throw err; // network: hard fail
        // Any other failure: fall through to the bundled list.
      }
    } else {
      keyTestPassed = true; // no test endpoint (should not happen)
    }
    // 2) Fetch the live voice list when the key test passed (falls back
    // to the bundled list on failure); bundled list when it did not.
    let voices = null;
    let live = false;
    if (keyTestPassed) {
      try {
        const liveList = await fetchLiveVoices(provider, key, region, state.modelId);
        if (liveList && liveList.length > 0) { voices = liveList; live = true; }
      } catch (e) {
        // Live list failed — bundled list is the fallback; keep going.
        if (!silent) setStatus("Live voice list failed (" + friendlyError(e) + ") — using the bundled list.", "error");
      }
    }
    if (!voices) voices = bundledVoices(provider, state.modelId);
    if (voices.length === 0) throw new Error("No voices available for this provider — the live list failed and there is no bundled list. Check the key and try again.");
    // Save key + region only after a successful connect.
    const keys = savedKeys(); keys[provider.id] = key; saveKeys(keys);
    if (region) lsSet("region:" + provider.id, region);
    state.voices = voices;
    state.liveVoices = live;
    state.connected = true;
    renderProviderCards();
    renderVoiceArea();
    refreshKeyStatus();
    updateGenerateNote();
    if (!keyTestPassed) {
      setStatus("Connected, but the live voice list could not be fetched — using the bundled list.", "error");
    }
    return true;
  } catch (err) {
    state.connected = false;
    els.keyStatus.textContent = friendlyError(err);
    els.keyStatus.classList.remove("saved");
    return false;
  } finally {
    state.connecting = false;
    els.connect.disabled = false;
  }
}

/* ---------- UI: voice list + settings ---------- */
function voicesForModel() {
  const modelId = state.modelId;
  return state.voices.filter((v) => !v.models || !modelId || v.models.includes(modelId));
}
function currentVoiceObj() {
  if (state.voiceName === "__custom") return null;
  return state.voices.find((v) => v.name === state.voiceName) || null;
}
function currentVoiceId() {
  if (state.voiceName === "__custom") return els.customVoice.value.trim();
  const v = currentVoiceObj();
  return v ? v.id : "";
}

function renderVoiceArea() {
  const provider = currentProvider();
  els.voiceArea.hidden = false;
  els.voiceSectionNote.textContent = provider.name + " — " + state.voices.length +
    (state.liveVoices ? " voices, fetched live just now." : " voices (bundled list — live fetch failed).") +
    " Each voice keeps its own settings.";
  els.voiceSource.textContent = state.liveVoices
    ? "Live list from " + provider.name + ". New voices appear automatically."
    : "Bundled list (the live fetch failed). Press Refresh to try again.";
  buildVoiceOptions();
  const saved = savedVoiceFor(provider.id);
  const list = voicesForModel();
  if (saved && list.some((v) => v.name === saved)) {
    els.voice.value = saved;
  } else if (saved) {
    els.voice.value = "__custom"; els.customVoice.hidden = false; els.customVoice.value = saved;
  } else if (list.length > 0) {
    els.voice.value = list[0].name;
  }
  els.voiceSearch.hidden = list.length <= 20;
  refreshVoicePanel();
  els.generate.disabled = false;
}

function buildVoiceOptions(filter) {
  const list = voicesForModel();
  const selected = els.voice.value;
  els.voice.innerHTML = "";
  const q = (filter || "").trim().toLowerCase();
  for (const v of list) {
    if (q && !(v.name + " " + (v.description || "")).toLowerCase().includes(q)) continue;
    const opt = document.createElement("option");
    opt.value = v.name;
    opt.textContent = v.name + (v.description ? " — " + v.description : "") +
      (isCustomized(state.providerId, v.name) ? "  ●" : "");
    els.voice.appendChild(opt);
  }
  const custom = document.createElement("option");
  custom.value = "__custom";
  custom.textContent = providerCustomLabel();
  els.voice.appendChild(custom);
  if ([...els.voice.options].some((o) => o.value === selected)) els.voice.value = selected;
}
function providerCustomLabel() {
  const id = state.providerId;
  if (id === "gemini") return "Custom voice…";
  if (id === "elevenlabs") return "Custom voice ID…";
  if (id === "fish") return "Custom voice ID…";
  if (id === "murf") return "Custom voice ID…";
  if (id === "speechify") return "Custom voice ID…";
  if (id === "azure") return "Custom voice name…";
  return "Custom voice…";
}

function settingsForModel(provider, modelId) {
  return (provider.settings || []).filter((s) => !s.models || !modelId || s.models.includes(modelId));
}
function renderSettingsFields() {
  const provider = currentProvider();
  const settings = settingsForModel(provider, state.modelId);
  const values = getVoiceSettings(provider.id, state.voiceName || "");
  const box = els.dynamicSettings;
  box.innerHTML = "";
  const voiceObj = currentVoiceObj();
  for (const s of settings) {
    // Azure style: options come from the voice's live StyleList.
    let options = s.options || [];
    if (provider.id === "azure" && s.key === "style") {
      options = (voiceObj && voiceObj.styles ? voiceObj.styles : []).map((x) => [x, x]);
      if (options.length === 0) continue; // this voice has no styles
      options = [["", "None"]].concat(options);
    }
    const field = document.createElement("div");
    field.className = "field";
    field.dataset.key = s.key;
    const label = document.createElement("label");
    label.textContent = s.label;
    label.htmlFor = "setting-" + s.key;
    field.appendChild(label);
    const value = values[s.key] !== undefined ? values[s.key] : settingSchemaDefault(provider, s);
    if (s.type === "textarea") {
      const ta = document.createElement("textarea");
      ta.id = "setting-" + s.key; ta.rows = s.rows || 3; ta.value = value || "";
      if (s.placeholder) ta.placeholder = s.placeholder;
      ta.addEventListener("input", () => savePanelEdits());
      field.appendChild(ta);
    } else if (s.type === "text") {
      const inp = document.createElement("input");
      inp.type = "text"; inp.id = "setting-" + s.key; inp.value = value || "";
      if (s.placeholder) inp.placeholder = s.placeholder;
      inp.addEventListener("input", () => savePanelEdits());
      field.appendChild(inp);
    } else if (s.type === "select") {
      const sel = document.createElement("select");
      sel.id = "setting-" + s.key;
      for (const [val, lab] of options) {
        const opt = document.createElement("option");
        opt.value = val; opt.textContent = lab;
        sel.appendChild(opt);
      }
      sel.value = String(value);
      sel.addEventListener("change", () => savePanelEdits());
      field.appendChild(sel);
    } else if (s.type === "slider") {
      const row = document.createElement("div");
      row.className = "slider-row";
      const inp = document.createElement("input");
      inp.type = "range"; inp.id = "setting-" + s.key;
      inp.min = String(s.min); inp.max = String(s.max); inp.step = String(s.step);
      inp.value = String(value);
      const out = document.createElement("span");
      out.className = "slider-value";
      out.textContent = String(value);
      inp.addEventListener("input", () => { out.textContent = inp.value; savePanelEdits(); });
      row.appendChild(inp); row.appendChild(out);
      field.appendChild(row);
    } else if (s.type === "boolean") {
      const wrap = document.createElement("label");
      wrap.className = "check";
      const inp = document.createElement("input");
      inp.type = "checkbox"; inp.id = "setting-" + s.key;
      inp.checked = Boolean(value);
      inp.addEventListener("change", () => savePanelEdits());
      wrap.appendChild(inp);
      wrap.appendChild(document.createTextNode(" " + s.label));
      field.appendChild(wrap);
    }
    if (s.note) {
      const hint = document.createElement("p");
      hint.className = "field-hint";
      hint.textContent = s.note;
      field.appendChild(hint);
    }
    box.appendChild(field);
  }
}
function readSettingsFields() {
  const provider = currentProvider();
  const out = {};
  for (const s of settingsForModel(provider, state.modelId)) {
    const el = $("setting-" + s.key);
    if (!el) continue;
    if (s.type === "boolean") out[s.key] = el.checked;
    else if (s.type === "slider") out[s.key] = parseFloat(el.value);
    else out[s.key] = el.value;
  }
  return out;
}

function refreshVoicePanel() {
  const provider = currentProvider();
  const name = state.voiceName = (els.voice.value === "__custom")
    ? (els.customVoice.value.trim() || "Custom") : els.voice.value;
  const voiceObj = currentVoiceObj();
  const settings = getVoiceSettings(provider.id, name);
  els.voiceSettingsName.textContent = name;
  const desc = voiceObj ? voiceObj.description : "";
  els.voiceSettingsDesc.textContent = desc
    ? provider.name + " describes this voice as: " + desc + "."
    : "A custom voice — it uses the provider defaults until you change them below.";
  els.voiceHint.textContent = els.voice.value === "__custom"
    ? "Type the voice " + (provider.id === "gemini" ? "name" : "ID") + " (it must exist at " + provider.name + ")."
    : (desc || provider.name + " voice") + ".";
  els.stylePresetField.hidden = provider.id !== "gemini";
  renderSettingsFields();
  els.voiceBadge.hidden = !isCustomized(provider.id, name);
  updateSettingsPreview();
  const custom = customizedVoices(provider.id);
  els.customVoicesNote.textContent = custom.length
    ? "Voices with custom settings (" + custom.length + "): " + custom.join(", ") + "  ●"
    : "";
  lsSet("voice:" + provider.id, els.voice.value === "__custom" ? els.customVoice.value.trim() : els.voice.value);
}
function updateSettingsPreview() {
  const provider = currentProvider();
  const settings = getVoiceSettings(provider.id, state.voiceName || "");
  if (provider.id === "gemini") {
    els.settingsPreview.value = composeStyle(settings);
    els.settingsPreviewHint.textContent = "Sent as a speech_metadata.style annotation; it shapes the delivery, it is never spoken.";
    return;
  }
  const shown = {};
  for (const s of settingsForModel(provider, state.modelId)) {
    const v = settings[s.key];
    if (v !== undefined && v !== "") shown[s.key] = v; // skip unset/empty
  }
  els.settingsPreview.value = JSON.stringify(shown, null, 2);
  els.settingsPreviewHint.textContent = "These settings are sent with every request for this voice (only the settings this provider and model support).";
}
function savePanelEdits() {
  const provider = currentProvider();
  setVoiceSettings(provider.id, state.voiceName, readSettingsFields());
  updateSettingsPreview();
  buildVoiceOptions(els.voiceSearch.value);
  els.voiceBadge.hidden = !isCustomized(provider.id, state.voiceName);
  const custom = customizedVoices(provider.id);
  els.customVoicesNote.textContent = custom.length
    ? "Voices with custom settings (" + custom.length + "): " + custom.join(", ") + "  ●"
    : "";
}

/* ---------- UI: text + chunk preview ---------- */
function maxChars() {
  const model = currentModel();
  const cap = model ? model.maxChars : 1500;
  const v = parseInt(els.maxChars.value, 10);
  return Number.isFinite(v) && v >= 200 ? Math.min(v, cap) : Math.min(1500, cap);
}
function gapSeconds() {
  const v = parseFloat(els.gap.value);
  return Number.isFinite(v) && v >= 0 ? Math.min(v, 3) : 0.5;
}
function updateCounts() {
  const text = els.narrationText.value;
  els.charCount.textContent = text.length.toLocaleString() + " characters";
  if (!text.trim()) { els.chunkEstimate.textContent = ""; return; }
  const n = splitBlocks(text, maxChars()).length;
  const provider = currentProvider();
  els.chunkEstimate.textContent = n + (n === 1 ? " API call" : " API calls") +
    (provider ? " · " + provider.name + " · " + provider.freeTier : "");
}
function updateGenerateNote() {
  const provider = currentProvider();
  if (!provider) return;
  const sleep = provider.sleepSec || 1;
  els.generateNote.textContent = "Free tier: " + provider.freeTier +
    " This tool waits " + sleep + "s between calls automatically, and retries once after " +
    (provider.retry429Sec || 60) + "s if it is rate-limited.";
}

/* ---------- UI: generate ---------- */
function setStatus(msg, kind) {
  els.status.textContent = msg;
  els.status.className = "status" + (kind ? " " + kind : "");
}
function makeChunkRow(i, block) {
  const li = document.createElement("li");
  li.id = "chunk-" + i;
  li.innerHTML =
    '<div class="chunk-head"><span class="chunk-title">Chunk ' + (i + 1) + " (" + block.length + ' chars)</span>' +
    '<span class="chunk-status">Queued</span></div>' +
    '<p class="chunk-text"></p>';
  li.querySelector(".chunk-text").textContent = block.length > 180 ? block.slice(0, 180) + "…" : block;
  return li;
}
function setRowState(li, stateName, statusText, errText) {
  li.classList.remove("active", "done", "error");
  if (stateName) li.classList.add(stateName);
  li.querySelector(".chunk-status").textContent = statusText;
  const old = li.querySelector(".chunk-err");
  if (old) old.remove();
  if (errText) {
    const p = document.createElement("p");
    p.className = "chunk-err";
    p.textContent = errText;
    li.appendChild(p);
  }
}
function attachPlayer(li, pcmBytes, sampleRate) {
  const audio = document.createElement("audio");
  audio.controls = true;
  audio.src = URL.createObjectURL(pcmToWavBlob(pcmBytes, sampleRate));
  li.appendChild(audio);
}
function friendlyError(err) {
  if (err instanceof ApiError) {
    if (err.status === 400) return "Bad request (400) — check the model name and voice. " + err.message;
    if (err.status === 401 || err.status === 403) return "Key rejected (HTTP " + err.status + ") — check the API key" + (state.providerId === "azure" ? " and region" : "") + ".";
    if (err.status === 402) return "Payment required (402) — this voice or model is not on the free tier.";
    if (err.status === 429) return "Rate/quota limit reached (HTTP 429) — wait and try again, or use another provider.";
    return err.message;
  }
  if (err instanceof TypeError) return "Network error — " + err.message;
  return err.message || String(err);
}

els.generate.addEventListener("click", async () => {
  const provider = currentProvider();
  const apiKey = savedKeyFor(provider.id) || els.apiKey.value.trim();
  const text = els.narrationText.value.trim();
  if (!state.connected) { setStatus("Connect a provider first (section 1).", "error"); return; }
  if (!apiKey) { setStatus("Enter and save your API key first (section 1).", "error"); return; }
  if (!text) { setStatus("Paste some narration text first (section 2).", "error"); return; }
  const voiceId = currentVoiceId();
  if (!voiceId) { setStatus("Pick a voice first (section 3).", "error"); return; }
  const voice = currentVoiceObj() || { id: voiceId, name: state.voiceName, description: "", locale: "" };
  const settings = getVoiceSettings(provider.id, state.voiceName);
  const model = state.modelId;
  const region = els.regionField.hidden ? "" : els.region.value;
  if (provider.id === "gemini" && model === "gemini-2.5-flash-preview-tts" && voiceId === "Ludo") {
    setStatus("Ludo is not available on gemini-2.5-flash-preview-tts — pick a 3.8 model for Ludo.", "error");
    return;
  }
  const sampleRate = sampleRateOf(provider);
  const sleepSec = provider.sleepSec || 1;
  const retrySec = provider.retry429Sec || 60;
  const blocks = splitBlocks(text, maxChars());
  const gap = gapSeconds();
  abortRequested = false;
  combinedPcm = null;
  combinedSampleRate = sampleRate;
  els.generate.disabled = true;
  els.stop.disabled = false;
  els.downloadRow.hidden = true;
  els.chunkList.innerHTML = "";
  const rows = blocks.map((b, i) => { const li = makeChunkRow(i, b); els.chunkList.appendChild(li); return li; });
  setStatus("Generating " + blocks.length + (blocks.length === 1 ? " chunk" : " chunks") + " with " + provider.name + "…");
  const pcmParts = [];
  let totalSeconds = 0;
  try {
    for (let i = 0; i < blocks.length; i++) {
      if (abortRequested) { setStatus("Stopped after " + i + " of " + blocks.length + " chunks.", "error"); break; }
      const li = rows[i];
      setRowState(li, "active", "Generating…");
      let result;
      try {
        result = await synthesizeBlock(blocks[i], { provider, model, voice, settings, key: apiKey, region });
      } catch (err) {
        if (err instanceof ApiError && err.status === 429) {
          setRowState(li, "active", "Rate-limited — retrying in " + retrySec + "s…");
          setStatus("Rate limit hit. Waiting " + retrySec + "s, then retrying this chunk once…");
          await sleep(retrySec * 1000);
          if (abortRequested) { setStatus("Stopped.", "error"); break; }
          result = await synthesizeBlock(blocks[i], { provider, model, voice, settings, key: apiKey, region });
        } else {
          throw err;
        }
      }
      const pcm = result.pcm;
      const seconds = pcm.length / 2 / sampleRate;
      totalSeconds += seconds;
      if (pcmParts.length > 0 && gap > 0) pcmParts.push(silenceBytes(gap, sampleRate));
      pcmParts.push(pcm);
      setRowState(li, "done", "Done — " + seconds.toFixed(1) + "s");
      attachPlayer(li, pcm, sampleRate);
      if (i < blocks.length - 1) {
        for (let s = sleepSec; s > 0; s--) {
          if (abortRequested) break;
          setStatus("Chunk " + (i + 1) + " of " + blocks.length + " done. Next call in " + s + "s…");
          await sleep(1000);
        }
      }
    }
  } catch (err) {
    const idx = pcmParts.length;
    if (rows[idx]) setRowState(rows[idx], "error", "Failed", friendlyError(err));
    setStatus("Generation stopped: " + friendlyError(err), "error");
    els.generate.disabled = false;
    els.stop.disabled = true;
    return;
  }
  if (pcmParts.length > 0) {
    const total = pcmParts.reduce((n, p) => n + p.length, 0);
    combinedPcm = new Uint8Array(total);
    let off = 0;
    for (const p of pcmParts) { combinedPcm.set(p, off); off += p.length; }
    els.totalDuration.textContent = "Total: " + totalSeconds.toFixed(1) + "s · " + pcmParts.length + " chunk(s) · " + provider.name + " · " + sampleRate + " Hz";
    els.downloadRow.hidden = false;
    setStatus(
      abortRequested
        ? "Stopped — " + pcmParts.length + " chunk(s) ready below."
        : "Done — " + pcmParts.length + " chunk(s), " + totalSeconds.toFixed(1) + "s total.",
      abortRequested ? "error" : "ok"
    );
  }
  els.generate.disabled = false;
  els.stop.disabled = true;
});

els.downloadCombined.addEventListener("click", () => {
  if (!combinedPcm) return;
  const blob = pcmToWavBlob(combinedPcm, combinedSampleRate);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "naz-voice-studio.wav";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

/* ---------- events ---------- */
els.toggleKey.addEventListener("click", () => {
  const show = els.apiKey.type === "password";
  els.apiKey.type = show ? "text" : "password";
  els.toggleKey.textContent = show ? "Hide" : "Show";
});
els.connect.addEventListener("click", () => connect(false));
els.useOurVoice.addEventListener("click", useOurVoice);
els.useShortVoice.addEventListener("click", useShortVoice);
els.forgetKey.addEventListener("click", () => {
  const keys = savedKeys(); delete keys[state.providerId]; saveKeys(keys);
  els.apiKey.value = "";
  state.connected = false;
  els.voiceArea.hidden = true;
  els.generate.disabled = true;
  renderProviderCards();
  refreshKeyStatus();
});
els.model.addEventListener("change", () => {
  state.modelId = els.model.value;
  lsSet("model:" + state.providerId, state.modelId);
  updateModelHint();
  const model = currentModel();
  if (model) {
    els.maxChars.max = String(model.maxChars);
    if (maxChars() > model.maxChars) els.maxChars.value = String(model.maxChars);
  }
  updateCounts();
  if (state.connected) {
    // Re-filter voices + settings for the new model. Murf's voice list
    // depends on the model (gen3 vs falcon), so re-fetch it there.
    if (state.providerId === "murf") {
      const key = savedKeyFor("murf") || els.apiKey.value.trim();
      if (key) {
        fetchLiveVoices(currentProvider(), key, "", state.modelId)
          .then((list) => {
            if (list && list.length > 0) { state.voices = list; state.liveVoices = true; }
            buildVoiceOptions(els.voiceSearch.value);
            refreshVoicePanel();
          })
          .catch(() => { buildVoiceOptions(els.voiceSearch.value); refreshVoicePanel(); });
        return;
      }
    }
    buildVoiceOptions(els.voiceSearch.value);
    refreshVoicePanel();
  }
});
els.region.addEventListener("change", () => lsSet("region:" + state.providerId, els.region.value));
els.copyProxyCommand.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText("python3 server.py"); els.proxyStatus.textContent = "Copied."; }
  catch (e) { els.proxyStatus.textContent = "Copy failed — the command is: python3 server.py"; }
});
els.retryProxy.addEventListener("click", async () => {
  state.proxyUp = null;
  await updateProxyBanner();
  if (state.proxyUp) els.keyStatus.textContent = "Local server is running — you can connect now.";
});
els.voice.addEventListener("change", () => {
  const isCustom = els.voice.value === "__custom";
  els.customVoice.hidden = !isCustom;
  refreshVoicePanel();
});
els.customVoice.addEventListener("input", () => refreshVoicePanel());
els.voiceSearch.addEventListener("input", () => buildVoiceOptions(els.voiceSearch.value));
els.refreshVoices.addEventListener("click", async () => {
  const provider = currentProvider();
  const key = savedKeyFor(provider.id) || els.apiKey.value.trim();
  if (!key) { setStatus("Save a key first.", "error"); return; }
  setStatus("Refreshing the voice list from " + provider.name + "…");
  try {
    const liveList = await fetchLiveVoices(provider, key, els.regionField.hidden ? "" : els.region.value, state.modelId);
    if (liveList && liveList.length > 0) {
      state.voices = liveList; state.liveVoices = true;
      renderVoiceArea();
      setStatus("Voice list refreshed — " + liveList.length + " voices.", "ok");
    } else {
      setStatus("The live list came back empty — keeping the current list.", "error");
    }
  } catch (err) {
    setStatus("Refresh failed: " + friendlyError(err), "error");
  }
});
els.stylePreset.addEventListener("change", () => {
  const preset = els.stylePreset.value;
  if (!preset) return;
  const provider = currentProvider();
  setVoiceSettings(provider.id, state.voiceName, { style: STYLES[preset] || "" });
  renderSettingsFields();
  updateSettingsPreview();
  els.stylePreset.value = "";
});
els.resetVoice.addEventListener("click", () => {
  resetVoiceSettings(state.providerId, state.voiceName);
  refreshVoicePanel();
});
els.resetAllVoices.addEventListener("click", () => {
  resetProviderVoices(state.providerId);
  refreshVoicePanel();
});
els.narrationText.addEventListener("input", updateCounts);
els.maxChars.addEventListener("input", updateCounts);
els.clearText.addEventListener("click", () => {
  els.narrationText.value = "";
  els.chunkPreview.hidden = true;
  updateCounts();
});
els.previewChunks.addEventListener("click", () => {
  const text = els.narrationText.value.trim();
  const box = els.chunkPreview;
  if (!text) { box.hidden = true; return; }
  const blocks = splitBlocks(text, maxChars());
  box.innerHTML = "";
  const h = document.createElement("h3");
  h.textContent = blocks.length + (blocks.length === 1 ? " chunk" : " chunks") + " — split at sentence ends, never mid-sentence:";
  box.appendChild(h);
  const ol = document.createElement("ol");
  blocks.forEach((b, i) => {
    const li = document.createElement("li");
    const head = document.createElement("span");
    head.innerHTML = "<strong>Chunk " + (i + 1) + "</strong> <span class=\"chars\">(" + b.length + " chars)</span>";
    li.appendChild(head);
    const p = document.createElement("p");
    p.textContent = b.length > 220 ? b.slice(0, 220) + "…" : b;
    li.appendChild(p);
    ol.appendChild(li);
  });
  box.appendChild(ol);
  box.hidden = false;
});
els.stop.addEventListener("click", () => { abortRequested = true; });

/* ---------- init ---------- */
function init() {
  if (!PROVIDERS || !PROVIDERS.providers || PROVIDERS.providers.length === 0) {
    setStatus("Could not load the provider list (providers-data.js). Check the file is next to index.html.", "error");
    return;
  }
  if (!PROVIDER_MAP[state.providerId]) state.providerId = "gemini";
  renderProviderCards();
  selectProvider(state.providerId);
  // Restore saved text prefs.
  els.maxChars.value = lsGet("max-chars", "1500");
  els.gap.value = lsGet("gap", "0.5");
  els.maxChars.addEventListener("change", () => lsSet("max-chars", els.maxChars.value));
  els.gap.addEventListener("change", () => lsSet("gap", els.gap.value));
  updateCounts();
}
init();
