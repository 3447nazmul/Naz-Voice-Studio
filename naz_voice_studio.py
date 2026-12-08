#!/usr/bin/env python3
"""Naz Voice Studio — narration voice generator, multi-provider.

Turn a narration script into a natural voice with the AI voice API of
your choice — Google Gemini (free, default), ElevenLabs, Fish Audio,
Murf, Speechify, or Microsoft Azure Speech. Pick the company, paste
your key, pick a voice; the tool handles the rest.

Provider/model definitions live in ONE file, providers.json (next to this
script). To add or update a provider, edit providers.json — the UI and
this CLI both read it. (Run tools/sync-providers-data.py afterwards so
the browser UI's embedded copy stays in sync.)

Keys: prefer the env var over --api-key so the key never appears in a
shell history or process list. Per provider:
  gemini      GEMINI_API_KEY        (https://aistudio.google.com/apikey)
  elevenlabs  ELEVENLABS_API_KEY    (https://elevenlabs.io/app/settings/api-keys)
  fish        FISH_API_KEY          (https://fish.audio/app/developers/get-started/)
  murf        MURF_API_KEY          (https://murf.ai/api)
  speechify   SPEECHIFY_API_KEY     (https://platform.speechify.ai/)
  azure       AZURE_SPEECH_KEY + AZURE_SPEECH_REGION (https://portal.azure.com/)
The key is never printed, logged, or written to disk.

Usage:
  naz_voice_studio.py --text "Your narration here." out.wav
  naz_voice_studio.py script.txt out.wav
  naz_voice_studio.py script.txt out.wav --provider elevenlabs --voice George
  naz_voice_studio.py script.txt out.wav --provider azure --voice "Pradeep" --region centralindia
  naz_voice_studio.py --list-providers
  naz_voice_studio.py --list-voices --provider speechify
  naz_voice_studio.py --list-models --provider fish

Defaults: provider gemini, voice Ludo, model gemini-3.8-flash-tts,
0.5s silence between blocks, max 1500 chars per call (capped at the
model's limit), 21s sleep between Gemini calls (free tier ~3/min).

Per-voice settings: every voice has its own saved settings in
voice-settings.json (next to this script), keyed by provider, then voice.
Without --style, the voice's stored style is used — set it once and
reuse it forever:

  naz_voice_studio.py --show-voice Ludo
  naz_voice_studio.py --set-voice-style Sulafat "warm, gentle narration"
  naz_voice_studio.py --set-voice-pace Fenrir fast
  naz_voice_studio.py --set-voice-setting elevenlabs George stability 0.7
  naz_voice_studio.py --reset-voice Ludo

--style overrides the stored style for one run only; it never writes to
voice-settings.json. Use --voice-settings to point at a different config
file. (An old flat voices.json is read as the Gemini section if
voice-settings.json does not exist yet.)

How it works: the text is split into blocks of at most --max-chars,
never splitting mid-sentence (splits at sentence end: । . ? !). Each
block is one request to the provider's TTS endpoint (see providers.json
and the README's per-provider agent contract). The audio is raw PCM
s16le mono, wrapped into a single .wav at the provider's sample rate.
On a 429 the script waits (provider.retry429Sec) and retries once.

For bulk voice work, the AI Studio web UI
(https://aistudio.google.com/generate-speech) has a higher limit — prefer
it when it works; use this tool / the API when AI Studio has a problem.
"""

import argparse
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import wave
import xml.sax.saxutils as saxutils

HERE = os.path.dirname(os.path.abspath(__file__))

DEFAULT_PROVIDER = "gemini"
DEFAULT_VOICE = "Ludo"  # "Confident and clear, Low pitch"
DEFAULT_DOC_STYLE = (
    "natural documentary narration, clear steady delivery, "
    "measured pace, neutral warm tone"
)
PACE_VALUES = ("very-slow", "slow", "natural", "fast", "very-fast")
PACE_PHRASES = {
    "very-slow": "speak very slowly, with long pauses",
    "slow": "speak slowly, with a measured pace",
    "natural": "",
    "fast": "speak briskly, at a lively pace",
    "very-fast": "speak quickly, at a fast energetic pace",
}

# Fallback if providers.json is missing (it never should be — it ships
# with the repo). Only Ludo's documentary style is embedded here; the
# full defaults live in providers.json.
FALLBACK_GEMINI_STYLE = (
    "natural human documentary narration, middle-aged male voice, "
    "deep and resonant, draw out the important and emotional words "
    "slightly, gentle elongation, speak the rest at a natural pace, "
    "varied rhythm, expressive intonation, a slight weight in the voice"
)


def load_providers(path=None):
    path = path or os.path.join(HERE, "providers.json")
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    return {p["id"]: p for p in data.get("providers", [])}


def default_settings_path():
    return os.path.join(HERE, "voice-settings.json")


def legacy_settings_path():
    return os.path.join(HERE, "voices.json")


def load_voice_settings(path):
    """Load voice settings: {provider: {voice: {setting: value}}}.

    A missing file means "no overrides": built-in defaults apply.
    An old flat voices.json (Gemini-only) is read as the gemini section.
    """
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            raise RuntimeError(f"{path}: expected a JSON object")
        return data
    legacy = legacy_settings_path()
    if os.path.exists(legacy) and os.path.basename(path) == "voice-settings.json":
        with open(legacy, encoding="utf-8") as f:
            data = json.load(f)
        return {"gemini": data if isinstance(data, dict) else {}}
    return {}


def save_voice_settings(path, settings, providers):
    ordered = {}
    for pid in providers:
        if pid in settings:
            ordered[pid] = settings[pid]
    for pid in settings:
        if pid not in ordered:
            ordered[pid] = settings[pid]
    with open(path, "w", encoding="utf-8") as f:
        json.dump(ordered, f, indent=2, ensure_ascii=False)
        f.write("\n")


def schema_default(provider, setting):
    if "default" in setting:
        return setting["default"]
    if setting["type"] == "select":
        return setting["options"][0][0] if setting.get("options") else ""
    if setting["type"] == "slider":
        return (setting["min"] + setting["max"]) / 2
    if setting["type"] == "boolean":
        return False
    return ""


def settings_for_model(provider, model_id):
    return [s for s in provider.get("settings", [])
            if not s.get("models") or not model_id or model_id in s["models"]]


def bundled_voices(provider, model_id=None):
    out = []
    for v in provider.get("bundledVoices", []):
        if v.get("models") and model_id and model_id not in v["models"]:
            continue
        out.append(v)
    return out


def get_voice_settings(provider, provider_id, voice_name, stored):
    """A voice's effective settings: schema defaults, then the bundled
    voice entry's own fields, then the stored overrides."""
    settings = {}
    for s in provider.get("settings", []):
        settings[s["key"]] = schema_default(provider, s)
    for v in provider.get("bundledVoices", []):
        if v["name"] == voice_name:
            for k, val in v.items():
                if k in settings:
                    settings[k] = val
    stored_section = (stored or {}).get(provider_id, {}) or {}
    if voice_name in stored_section:
        for k, val in (stored_section[voice_name] or {}).items():
            settings[k] = val
    return settings


def compose_style(settings):
    """The style string actually sent to the Gemini API for a voice."""
    out = (settings.get("style") or "").strip()
    phrase = PACE_PHRASES.get(settings.get("pace") or "natural", "")
    if phrase:
        out = f"{out}, {phrase}" if out else phrase
    tone = (settings.get("tone") or "").strip()
    if tone:
        out = f"{out}. {tone}" if out else tone
    return out


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused, verify the endpoint")


def http_request(method, url, headers=None, body=None, timeout=300):
    """One HTTP call. Returns (status, content_type, body_bytes).

    Raises RuntimeError("HTTP <code>: <body snippet>") on error status.
    """
    data = None
    if body is not None:
        data = body.encode("utf-8") if isinstance(body, str) else json.dumps(body).encode("utf-8")
    request = urllib.request.Request(
        url, data=data, headers=headers or {}, method=method)
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(request, timeout=timeout) as response:
            return response.status, response.headers.get("Content-Type", ""), response.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:400]
        raise RuntimeError(f"HTTP {exc.code}: {detail}")
    except urllib.error.URLError as exc:
        raise RuntimeError(f"network error reaching {url}: {exc.reason}")


def provider_base_url(provider, region=""):
    return (provider.get("baseUrl") or "").replace("{region}", region or "")


def apply_auth(provider, url, headers, api_key):
    auth = provider.get("auth") or {}
    if auth.get("type") == "query":
        sep = "&" if "?" in url else "?"
        url += sep + urllib.request.quote(auth.get("param", "key")) + "=" + urllib.request.quote(api_key)
    elif auth.get("type") == "header":
        headers[auth["header"]] = (auth.get("prefix") or "") + api_key
    return url


def call_provider(provider, method, path, api_key, region="", body=None,
                  extra_headers=None, base_url=None):
    """Call a provider endpoint. Returns (status, content_type, bytes)."""
    base = base_url or provider_base_url(provider, region)
    url = base + path
    headers = dict(extra_headers or {})
    url = apply_auth(provider, url, headers, api_key)
    if body is not None and "Content-Type" not in headers:
        headers["Content-Type"] = "application/json"
    return http_request(method, url, headers, body)

def fetch_live_voices(provider, api_key, model_id, region="", base_url=None):
    """Fetch the provider's live voice list. Returns a list of dicts
    {id, name, description, locale} or None when there is no list endpoint."""
    ep = provider.get("voicesEndpoint") or {}
    path = ep.get("path")
    if not path:
        return None  # no list endpoint — bundled catalog only (Gemini)
    if provider["id"] == "murf":
        path = "/v1/speech/voices?model=" + urllib.request.quote(model_id)
    elif provider["id"] == "fish":
        path = "/model?page_size=100"
    status, ctype, raw = call_provider(
        provider, ep.get("method", "GET"), path, api_key, region, base_url=base_url)
    data = json.loads(raw.decode("utf-8"))
    out = []
    pid = provider["id"]
    if pid == "elevenlabs":
        for v in data.get("voices", []):
            labels = v.get("labels") or {}
            out.append({"id": v["voice_id"], "name": v["name"],
                        "description": " · ".join(x for x in [v.get("category"), labels.get("accent"), labels.get("gender")] if x),
                        "locale": ""})
    elif pid == "fish":
        items = data if isinstance(data, list) else data.get("items", [])
        for v in items:
            out.append({"id": v["_id"], "name": v.get("title") or v["_id"],
                        "description": ", ".join(v.get("languages") or []) or "Fish voice",
                        "locale": ""})
    elif pid == "murf":
        for v in data if isinstance(data, list) else []:
            out.append({"id": v["voiceId"], "name": v.get("displayName") or v["voiceId"],
                        "description": " · ".join(x for x in [v.get("gender"), v.get("locale")] if x),
                        "locale": v.get("locale", "")})
    elif pid == "speechify":
        # Cursor pagination, up to 3 pages.
        page = data
        for _ in range(3):
            for v in page.get("voices", []):
                out.append({"id": v["id"], "name": v.get("display_name") or v.get("name") or v["id"],
                            "description": " · ".join(x for x in [v.get("gender"), v.get("locale")] if x),
                            "locale": v.get("locale", "")})
            cursor = page.get("next_cursor")
            if not cursor:
                break
            status, ctype, raw = call_provider(
                provider, "GET", "/v1/voices?cursor=" + urllib.request.quote(cursor),
                api_key, region, base_url=base_url)
            page = json.loads(raw.decode("utf-8"))
    elif pid == "azure":
        for v in data if isinstance(data, list) else []:
            out.append({"id": v["ShortName"], "name": v.get("DisplayName") or v["ShortName"],
                        "description": " · ".join(x for x in [v.get("Locale"), v.get("Gender")] if x),
                        "locale": v.get("Locale", "")})
    return out


def resolve_voice_id(provider, voice, model_id, api_key, region="", base_url=None):
    """--voice may be a name ("George", "Pradeep") or an ID. Resolve a
    name through the bundled list first, then the live list if a key is
    available; otherwise pass the value through unchanged (the API will
    reject it if it does not exist)."""
    for v in bundled_voices(provider, model_id):
        if v["name"] == voice:
            return v.get("voice_id") or v["name"]
        if (v.get("voice_id") or "") == voice:
            return voice
    if api_key:
        try:
            live = fetch_live_voices(provider, api_key, model_id, region, base_url)
        except RuntimeError:
            live = None
        if live:
            for v in live:
                if v["name"] == voice:
                    return v["id"]
    return voice


def voice_locale(provider, voice_name, voice_id, model_id):
    for v in bundled_voices(provider, model_id):
        if v["name"] == voice_name or (v.get("voice_id") or "") == voice_id:
            return v.get("locale", "")
    return ""


# ---------- synthesis: one adapter per provider ----------
# Each returns raw PCM s16le mono bytes at provider.tts.sampleRate.

def synthesize_gemini(text, model, voice_id, settings, api_key, base_url=None):
    """The proven Gemini contract: POST /v1beta/interactions, model in
    the JSON body; response steps[] -> model_output -> audio -> data
    (base64 PCM s16le 24 kHz mono)."""
    style = compose_style(settings)
    text_obj = {"type": "text", "text": text}
    if style:
        text_obj["annotations"] = [{"type": "speech_metadata", "style": style}]
    body = {
        "model": model,
        "input": [{"type": "user_input", "content": [text_obj]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": voice_id}]},
    }
    provider = {"auth": {"type": "query", "param": "key"},
                "baseUrl": base_url or "https://generativelanguage.googleapis.com"}
    status, ctype, raw = call_provider(provider, "POST", "/v1beta/interactions",
                                       api_key, body=body)
    payload = json.loads(raw.decode("utf-8"))
    audio_b64 = None
    for step in payload.get("steps", []):
        if step.get("type") == "model_output":
            for part in step.get("content", []):
                if part.get("type") == "audio" and part.get("data"):
                    audio_b64 = part["data"]
    if not audio_b64:
        raise RuntimeError(f"No audio in API response: {json.dumps(payload)[:400]}")
    return base64.b64decode(audio_b64)


def synthesize_elevenlabs(text, model, voice_id, settings, api_key, base_url=None):
    provider = {"auth": {"type": "header", "header": "xi-api-key"},
                "baseUrl": base_url or "https://api.elevenlabs.io"}
    v4 = model in ("eleven_v4", "eleven_v4_turbo")
    voice_settings = {
        "stability": float(settings.get("stability", 0.5)),
        "similarity_boost": float(settings.get("similarity_boost", 0.75)),
    }
    if not v4:
        voice_settings["style"] = float(settings.get("style", 0))
        voice_settings["speed"] = float(settings.get("speed", 1))
        if model == "eleven_multilingual_v2" and "use_speaker_boost" in settings:
            voice_settings["use_speaker_boost"] = bool(settings["use_speaker_boost"])
    body = {"text": text, "model_id": model, "voice_settings": voice_settings}
    if settings.get("language_code"):
        body["language_code"] = settings["language_code"]
    path = "/v1/text-to-speech/" + urllib.request.quote(voice_id) + "?output_format=pcm_24000"
    status, ctype, raw = call_provider(provider, "POST", path, api_key, body=body)
    if not raw:
        raise RuntimeError("Empty audio from ElevenLabs")
    return raw


def synthesize_fish(text, model, voice_id, settings, api_key, base_url=None):
    provider = {"auth": {"type": "header", "header": "Authorization", "prefix": "Bearer "},
                "baseUrl": base_url or "https://api.fish.audio"}
    body = {
        "text": text,
        "reference_id": voice_id,
        "format": "pcm",
        "sample_rate": 44100,
        "prosody": {"speed": float(settings.get("speed", 1))},
        "temperature": float(settings.get("temperature", 0.7)),
        "normalize": settings.get("normalize", True) is not False,
    }
    if model != "s3-pro-free" and settings.get("latency"):
        body["latency"] = settings["latency"]
    status, ctype, raw = call_provider(
        provider, "POST", "/v1/tts", api_key, body=body,
        extra_headers={"model": model})
    if not raw:
        raise RuntimeError("Empty audio from Fish Audio")
    return raw


def synthesize_murf(text, model, voice_id, settings, api_key, base_url=None,
                    locale="en-US"):
    provider = {"auth": {"type": "header", "header": "api-key"},
                "baseUrl": base_url or "https://api.murf.ai"}
    style = "Conversational"
    if model == "gen3":
        style = (settings.get("style_custom") or "").strip() or settings.get("style") or "Conversational"
    body = {
        "text": text,
        "voiceId": voice_id,
        "locale": locale or "en-US",
        "modelVersion": "FALCON" if model == "falcon-2.1" else "GEN3",
        "format": "PCM",
        "sampleRate": 24000,
        "encodeAsBase64": True,
        "rate": int(settings.get("rate", 0)),
        "pitch": int(settings.get("pitch", 0)),
        "volumeOffset": int(settings.get("volume", 0)),
        "style": style,
    }
    status, ctype, raw = call_provider(provider, "POST", "/v1/speech/generate", api_key, body=body)
    payload = json.loads(raw.decode("utf-8"))
    if payload.get("encodedAudio"):
        return base64.b64decode(payload["encodedAudio"])
    if payload.get("audioFile"):
        status, ctype, audio = http_request("GET", payload["audioFile"])
        if audio[:4] == b"RIFF":
            # WAV container: find the "data" chunk.
            off = 12
            while off + 8 <= len(audio):
                chunk_id = audio[off:off + 4]
                size = int.from_bytes(audio[off + 4:off + 8], "little")
                if chunk_id == b"data":
                    return audio[off + 8:off + 8 + size]
                off += 8 + size + (size % 2)
            raise RuntimeError("Murf WAV file has no data chunk")
        return audio
    raise RuntimeError(f"No audio in Murf response: {json.dumps(payload)[:400]}")


def synthesize_speechify(text, model, voice_id, settings, api_key, base_url=None):
    provider = {"auth": {"type": "header", "header": "Authorization", "prefix": "Bearer "},
                "baseUrl": base_url or "https://api.speechify.ai"}
    rate = settings.get("rate") or "medium"
    pitch = int(settings.get("pitch", 0))
    if rate != "medium" or pitch != 0:
        pitch_attr = f' pitch="{pitch:+d}st"' if pitch else ""
        text = (f'<speak><prosody rate="{rate}"{pitch_attr}>'
                f"{saxutils.escape(text)}</prosody></speak>")
    body = {"input": text, "voice_id": voice_id, "model": model,
            "output_format": "pcm_24000"}
    if settings.get("language"):
        body["language"] = settings["language"]
    status, ctype, raw = call_provider(provider, "POST", "/v1/audio/speech", api_key, body=body)
    payload = json.loads(raw.decode("utf-8"))
    if not payload.get("audio_data"):
        raise RuntimeError(f"No audio in Speechify response: {json.dumps(payload)[:400]}")
    return base64.b64decode(payload["audio_data"])


def synthesize_azure(text, model, voice_id, settings, api_key, region="", base_url=None, locale="bn-BD"):
    provider = {"auth": {"type": "header", "header": "Ocp-Apim-Subscription-Key"},
                "baseUrl": base_url or "https://{region}.tts.speech.microsoft.com"}
    rate = int(settings.get("rate", 0))
    pitch = int(settings.get("pitch", 0))
    style = (settings.get("style") or "").strip()
    inner = (f'<prosody rate="{rate:+d}%" pitch="{pitch:+d}st">'
             f"{saxutils.escape(text)}</prosody>")
    if style:
        inner = f'<mstts:express-as style="{saxutils.escape(style)}">{inner}</mstts:express-as>'
    mstts = ' xmlns:mstts="http://www.w3.org/2001/mstts"' if style else ""
    ssml = (f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis"{mstts} '
            f'xml:lang="{locale}"><voice name="{saxutils.escape(voice_id)}">{inner}</voice></speak>')
    status, ctype, raw = call_provider(
        provider, "POST", "/cognitiveservices/v1", api_key, region=region,
        body=ssml, extra_headers={
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "raw-24khz-16bit-mono-pcm",
        })
    if not raw:
        raise RuntimeError("Empty audio from Azure Speech")
    return raw


SYNTHESIZERS = {
    "gemini": synthesize_gemini,
    "elevenlabs": synthesize_elevenlabs,
    "fish": synthesize_fish,
    "murf": synthesize_murf,
    "speechify": synthesize_speechify,
    "azure": synthesize_azure,
}


def synthesize_block(provider_id, text, model, voice_id, settings, api_key,
                     region="", base_url=None, locale=""):
    fn = SYNTHESIZERS[provider_id]
    if provider_id == "murf":
        return fn(text, model, voice_id, settings, api_key, base_url, locale=locale)
    if provider_id == "azure":
        return fn(text, model, voice_id, settings, api_key, region, base_url, locale=locale)
    return fn(text, model, voice_id, settings, api_key, base_url)


def split_blocks(text, max_chars):
    """Split text into blocks of at most max_chars, never mid-sentence."""
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    if not paragraphs:
        paragraphs = [text.strip()]
    # If the text has no blank lines, treat each non-empty line as a unit.
    units = []
    for para in paragraphs:
        lines = [ln.strip() for ln in para.splitlines() if ln.strip()]
        units.extend(lines if len(lines) > 1 else [para])
    blocks, current = [], ""
    sentence_end = re.compile(r"([।.!?])\s+")
    for unit in units:
        if len(current) + len(unit) + 1 <= max_chars:
            current = f"{current} {unit}".strip()
            continue
        if current:
            blocks.append(current)
        if len(unit) <= max_chars:
            current = unit
            continue
        # One long unit: split at sentence ends.
        current = ""
        for piece in sentence_end.split(unit):
            if not piece.strip():
                continue
            candidate = f"{current} {piece}".strip()
            if len(candidate) <= max_chars:
                current = candidate
            else:
                if current:
                    blocks.append(current)
                current = piece.strip()
        if current:
            blocks.append(current)
            current = ""
    if current:
        blocks.append(current)
    return blocks

def main(argv=None):
    providers = load_providers()
    parser = argparse.ArgumentParser(
        description="Generate narration voice with an AI voice API.",
        epilog="Keys: pass --api-key or set the provider's env var "
               "(GEMINI_API_KEY, ELEVENLABS_API_KEY, FISH_API_KEY, "
               "MURF_API_KEY, SPEECHIFY_API_KEY, or AZURE_SPEECH_KEY "
               "+ AZURE_SPEECH_REGION). Keys are never printed or stored.",
    )
    parser.add_argument("text_file", nargs="?",
                        help="text file with the narration script")
    parser.add_argument("out", nargs="?",
                        help="output .wav file")
    parser.add_argument("--text", dest="text",
                        help="narration text inline (instead of a file)")
    parser.add_argument("--provider", default=DEFAULT_PROVIDER,
                        choices=sorted(providers),
                        help=f"voice provider (default: {DEFAULT_PROVIDER})")
    parser.add_argument("--model", default=None,
                        help="TTS model (default: the provider's default model)")
    parser.add_argument("--api-key", dest="api_key", default=None,
                        help="API key for the provider (or set its env var)")
    parser.add_argument("--region", default=None,
                        help="Azure region (or set AZURE_SPEECH_REGION)")
    parser.add_argument("--voice", default=DEFAULT_VOICE,
                        help=f"voice name or ID (default: {DEFAULT_VOICE})")
    parser.add_argument("--style", default=None,
                        help="speaking style for this run only (Gemini; "
                             "overrides the voice's stored style; never saved). "
                             "Empty string = no style.")
    parser.add_argument("--voice-settings", default=None,
                        help="path to a voice-settings.json config (default: "
                             "voice-settings.json next to this script)")
    parser.add_argument("--show-voice",
                        help="show one voice's stored settings and exit")
    parser.add_argument("--set-voice-setting", nargs=3,
                        metavar=("PROVIDER", "VOICE", "KEY=VALUE"),
                        help="set one voice setting, e.g. --set-voice-setting "
                             "elevenlabs George stability=0.7, and exit")
    parser.add_argument("--set-voice-style", nargs=2, metavar=("NAME", "STYLE"),
                        help="set a Gemini voice's style in voice-settings.json "
                             "and exit (set once, reuse forever)")
    parser.add_argument("--set-voice-pace", nargs=2, metavar=("NAME", "PACE"),
                        help="set a Gemini voice's pace in voice-settings.json "
                             "and exit (one of: very-slow, slow, natural, fast, "
                             "very-fast)")
    parser.add_argument("--set-voice-tone", nargs=2, metavar=("NAME", "TONE"),
                        help="set a Gemini voice's tone notes in "
                             "voice-settings.json and exit")
    parser.add_argument("--reset-voice",
                        help="reset one voice to its built-in default in "
                             "voice-settings.json and exit")
    parser.add_argument("--gap", type=float, default=0.5,
                        help="silence in seconds between blocks (default: 0.5)")
    parser.add_argument("--max-chars", type=int, default=None,
                        help="max characters per API call (default: the model's "
                             "limit, e.g. 1500 for Gemini)")
    parser.add_argument("--no-sleep", action="store_true",
                        help="do not wait between calls")
    parser.add_argument("--list-providers", action="store_true",
                        help="list the providers and exit")
    parser.add_argument("--list-models", action="store_true",
                        help="list the provider's models and exit")
    parser.add_argument("--list-voices", action="store_true",
                        help="list the provider's voices and exit (live list "
                             "when a key is available, bundled list otherwise)")
    parser.add_argument("--endpoint", default=None,
                        help=argparse.SUPPRESS)  # testing override (Gemini)
    parser.add_argument("--base-url", default=None,
                        help=argparse.SUPPRESS)  # testing override (any provider)
    args = parser.parse_args(argv)

    provider = providers[args.provider]
    model = args.model or provider.get("defaultModel")
    models = {m["id"]: m for m in provider.get("models", [])}
    if model not in models:
        parser.error(f"--model: unknown model {model!r} for {args.provider}; "
                     f"choices: {', '.join(models)}")
    model_def = models[model]
    max_chars = args.max_chars or model_def.get("maxChars", 1500)
    if max_chars > model_def.get("maxChars", 1500):
        print(f"note: --max-chars capped at this model's limit "
              f"({model_def['maxChars']})", file=sys.stderr)
        max_chars = model_def["maxChars"]
    sample_rate = (provider.get("tts") or {}).get("sampleRate", 24000)
    sleep_sec = provider.get("sleepSec", 1)
    retry_sec = provider.get("retry429Sec", 60)

    settings_path = args.voice_settings or default_settings_path()
    stored = load_voice_settings(settings_path)

    if args.list_providers:
        for pid in sorted(providers):
            p = providers[pid]
            print(f"{pid:<12} {p['name']} — {p['tagline']}")
            print(f"{'':<12} free tier: {p['freeTier']}")
            print(f"{'':<12} env: {p.get('envVar', '')}"
                  + (f" + {p['envVarExtra']}" if p.get("envVarExtra") else ""))
        return 0

    if args.list_models:
        for m in provider.get("models", []):
            mark = " (default)" if m["id"] == provider.get("defaultModel") else ""
            print(f"{m['id']:<32} max {m.get('maxChars', '?')} chars{mark}")
            print(f"{'':<32} {m.get('notes', '')}")
        return 0

    if args.list_voices:
        api_key = args.api_key or os.environ.get(provider.get("envVar", ""), "")
        region = args.region or os.environ.get(provider.get("envVarExtra", ""), "")
        live = None
        if api_key:
            try:
                live = fetch_live_voices(provider, api_key, model, region, args.base_url)
            except RuntimeError as exc:
                print(f"live list failed ({exc}) — showing the bundled list",
                      file=sys.stderr)
        if live:
            for v in live:
                print(f"{v['name']:<20} {v['description']}")
            print(f"\n{len(live)} voices, fetched live from {provider['name']}.")
        else:
            for v in bundled_voices(provider, model):
                desc = v.get("description", "")
                print(f"{v['name']:<20} {desc}")
            print(f"\nbundled list for {provider['name']} ({model}). "
                  "Pass a key to fetch the live list.")
        return 0

    if args.show_voice:
        s = get_voice_settings(provider, args.provider, args.show_voice, stored)
        print(f"provider:    {args.provider}")
        print(f"voice:       {args.show_voice}")
        for k, v in s.items():
            print(f"{k:<13} {v}")
        if args.provider == "gemini":
            print(f"sent to API: {compose_style(s)}")
        return 0

    def _save_and_exit(msg):
        save_voice_settings(settings_path, stored, providers)
        print(msg)
        return 0

    if args.set_voice_setting:
        pid, voice, kv = args.set_voice_setting
        if pid not in providers:
            parser.error(f"--set-voice-setting: unknown provider {pid!r}")
        if "=" not in kv:
            parser.error("--set-voice-setting: use KEY=VALUE")
        key, value = kv.split("=", 1)
        schema = {s["key"]: s for s in settings_for_model(providers[pid], None)}
        if key not in schema:
            parser.error(f"--set-voice-setting: unknown setting {key!r} for "
                         f"{pid}; choices: {', '.join(schema)}")
        setting = schema[key]
        if setting["type"] == "slider":
            try:
                value = float(value)
            except ValueError:
                parser.error(f"--set-voice-setting: {key} must be a number")
            if not (setting["min"] <= value <= setting["max"]):
                parser.error(f"--set-voice-setting: {key} must be between "
                             f"{setting['min']} and {setting['max']}")
        elif setting["type"] == "boolean":
            if value.lower() in ("true", "1", "yes"):
                value = True
            elif value.lower() in ("false", "0", "no"):
                value = False
            else:
                parser.error(f"--set-voice-setting: {key} must be true/false")
        elif setting["type"] == "select":
            allowed = [o[0] for o in setting.get("options", [])]
            if allowed and value not in allowed:
                parser.error(f"--set-voice-setting: {key} must be one of "
                             f"{', '.join(allowed)}")
        entry = get_voice_settings(providers[pid], pid, voice, stored)
        entry[key] = value
        stored.setdefault(pid, {})[voice] = entry
        return _save_and_exit(f"saved {key}={value} for {voice} ({pid}) in {settings_path}")

    if args.set_voice_style or args.set_voice_pace or args.set_voice_tone:
        if args.provider != "gemini":
            parser.error("--set-voice-style/pace/tone are Gemini settings; "
                         "use --set-voice-setting for other providers")
        if args.set_voice_style:
            name, style = args.set_voice_style
            entry = get_voice_settings(provider, "gemini", name, stored)
            entry["style"] = style
            stored.setdefault("gemini", {})[name] = entry
            return _save_and_exit(f"saved style for {name} in {settings_path}")
        if args.set_voice_pace:
            name, pace = args.set_voice_pace
            if pace not in PACE_VALUES:
                parser.error(f"--set-voice-pace: pace must be one of "
                             f"{', '.join(PACE_VALUES)}")
            entry = get_voice_settings(provider, "gemini", name, stored)
            entry["pace"] = pace
            stored.setdefault("gemini", {})[name] = entry
            return _save_and_exit(f"saved pace={pace} for {name} in {settings_path}")
        name, tone = args.set_voice_tone
        entry = get_voice_settings(provider, "gemini", name, stored)
        entry["tone"] = tone
        stored.setdefault("gemini", {})[name] = entry
        return _save_and_exit(f"saved tone notes for {name} in {settings_path}")

    if args.reset_voice:
        name = args.reset_voice
        entry = get_voice_settings(provider, args.provider, name, {})
        stored.setdefault(args.provider, {})[name] = entry
        return _save_and_exit(f"reset {name} ({args.provider}) to its built-in "
                              f"default in {settings_path}")

    # ---- generation ----
    if args.text:
        text = args.text.strip()
    elif args.text_file:
        with open(args.text_file, encoding="utf-8") as f:
            text = f.read().strip()
    else:
        parser.error("give a text file or --text")
    if not args.out:
        parser.error("give an output .wav file")
    if not text:
        parser.error("no text to narrate")
    api_key = args.api_key or os.environ.get(provider.get("envVar", ""), "")
    if not api_key:
        parser.error(f"no API key: pass --api-key or set {provider.get('envVar', '')}")
    region = args.region or os.environ.get(provider.get("envVarExtra", ""), "")
    if args.provider == "azure" and not region:
        parser.error("Azure needs a region: pass --region or set AZURE_SPEECH_REGION")

    voice_id = resolve_voice_id(provider, args.voice, model, api_key, region, args.base_url)
    locale = voice_locale(provider, args.voice, voice_id, model)
    settings = get_voice_settings(provider, args.provider, args.voice, stored)
    if args.provider == "gemini" and args.style is not None:
        # One-run override: replaces the composed style, never saved.
        settings = dict(settings)
        settings["style"] = args.style
        settings["pace"] = "natural"
        settings["tone"] = ""
    if args.provider == "gemini" and model == "gemini-2.5-flash-preview-tts" and args.voice == "Ludo":
        print("warning: Ludo is not available on gemini-2.5-flash-preview-tts; "
              "use a 3.8 model for Ludo", file=sys.stderr)

    base_url = args.base_url or (args.endpoint if args.provider == "gemini" else None)
    blocks = split_blocks(text, max_chars)
    print(f"{len(blocks)} block(s), provider={args.provider}, model={model}, "
          f"voice={args.voice} ({voice_id})")
    if args.provider == "gemini":
        print(f'style="{compose_style(settings)}"')
    pcm_all = bytearray()

    def silence(seconds):
        return b"\x00\x00" * int(sample_rate * seconds)

    for n, block in enumerate(blocks, 1):
        try:
            pcm = synthesize_block(args.provider, block, model, voice_id,
                                   settings, api_key, region, base_url, locale)
        except RuntimeError as exc:
            if "429" in str(exc):
                print(f"rate-limited, waiting {retry_sec}s and retrying once...",
                      file=sys.stderr)
                time.sleep(retry_sec)
                pcm = synthesize_block(args.provider, block, model, voice_id,
                                       settings, api_key, region, base_url, locale)
            else:
                raise
        if pcm_all and args.gap > 0:
            pcm_all += silence(args.gap)
        pcm_all += pcm
        print(f"  block {n}/{len(blocks)}: "
              f"{len(pcm) / 2 / sample_rate:.1f}s ({len(block)} chars)")
        if not args.no_sleep and n < len(blocks):
            time.sleep(sleep_sec)
    with wave.open(args.out, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)  # s16le
        wav.setframerate(sample_rate)
        wav.writeframes(bytes(pcm_all))
    total = len(pcm_all) / 2 / sample_rate
    print(f"OK {args.out} ({total:.1f}s, provider={args.provider}, model={model}, "
          f"voice={args.voice}, {sample_rate} Hz)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
