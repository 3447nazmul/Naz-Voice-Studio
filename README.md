# Naz Voice Studio

**Turn narration text into natural voice — with the AI voice API you choose. Free, local-first, no install.**

Naz Voice Studio generates documentary-quality narration from your text.
Pick a provider, pick a model, paste your API key, and it connects itself
— the key is tested and the live voice list is fetched from the provider.
Download a WAV, or drive the same engine from a terminal or an AI agent
with the included CLI.

- **Humans:** the web UI (`index.html`) — no build step, no npm, no server
  (except for the two providers that need the tiny local server — see below).
- **AI agents & terminal users:** the CLI (`naz_voice_studio.py`), or call
  a provider's API directly with the contract documented below.
- **Free tiers:** every provider ships with a free tier (see the table).
  Keys are free to create; no billing is set up by this tool.

> **AI Studio first:** for bulk Gemini voice work, the AI Studio web UI
> (<https://aistudio.google.com/generate-speech>) has a higher limit —
> prefer it when it works. Use this tool / the API when AI Studio has a
> problem.

Developed by **Naz Neural Labs** — <https://nazneurallabs.dev> ·
<nazneurallabs@gmail.com> · <https://github.com/3447nazmul>

---

## Providers

Six providers, verified against their live docs on 2026-12-08. Gemini is
the default. Every provider works in many languages — pick any provider,
paste its API key, and choose a voice in your language.

| Provider | Models | Free tier |
|---|---|---|
| **Google Gemini** (default) | gemini-3.8-flash-tts, lite, 2.5-flash-preview-tts | 10 req/day, ~3/min. No billing, no card. |
| **ElevenLabs** | eleven_v4, v4_turbo, v3, flash_v2_5, multilingual_v2 | 10,000 credits/mo (~10 min), non-commercial |
| **Fish Audio** | s3-pro, s3-pro-free, drama-3, s2.1-pro, s2-pro | s3-pro-free $0 (fair-use, through 2026-12-31) |
| **Murf AI** | Gen 3, Falcon 2.1 | Free trial 100,000 chars |
| **Speechify** | Simba 3.5, 3.2, 3.0 | **500,000 chars/mo**, no card, commercial use |
| **Microsoft Azure Speech** | Neural, Neural HD | F0: 0.5M Neural chars/mo |

**Not included, on purpose:**

| Provider | Why not |
|---|---|
| OpenAI TTS | All `/v1/audio/speech` models are deprecated; the service shuts down **2027-01-06**. |
| Google Cloud Text-to-Speech | API-key auth is rejected with 401 ("API keys are not supported by this API") — it needs an OAuth2 service-account token, which does not fit this tool's paste-a-key model. |
| Resemble AI | Free tier unverifiable from official docs, and the synthesis host blocks browser CORS. |
| PlayHT | Shut down 2025-12-31. |

---

## Quick start — web UI (no install)

1. Download or clone this repo.
2. **Double-click `index.html`.** It opens in your browser and works
   standalone — no server, no install.
3. **Pick a provider** (section 1) — a card per company, with its free
   tier. Pick a **model**, paste that provider's **API key**, and click
   **Connect**. The key is tested and the live voice list is fetched;
   new voices appear automatically. The key is stored **only in your
   browser's localStorage** and sent **only to that provider's API**
   (or to the local server on your own machine, for the two providers
   that need it). It is never uploaded anywhere else. You can connect
   several providers and switch between them any time.
4. Paste your narration (section 2), pick a voice and its settings
   (section 3), click **Generate voice**.
5. Play each chunk, then **Download combined WAV** — one mono 16-bit
   WAV at the provider's sample rate (usually 24 kHz), ready for any
   video editor.

**Our Voice — one click:** the card at the top of the page
("Ludo — এক ক্লিকে") holds the channel's two saved Ludo presets, side by
side, with their style text written out in the card itself. Both pick
Gemini + `gemini-3.8-flash-tts` + **Ludo** in one click and show the voice
list right away — no key needed just to see Ludo. Paste the Gemini key
and Connect, then Generate.
- **“▶ Ludo Now” (long videos)** — the saved documentary style (v9):
  “natural human documentary narration, middle-aged male voice, deep and
  resonant, draw out the important and emotional words slightly, gentle
  elongation, speak the rest at a natural pace, varied rhythm, expressive
  intonation, a slight weight in the voice”.
- **“▶ Short Now” (Shorts)** — the user-confirmed fast style (41.5s for
  99 words): “Brisk, fast-paced documentary narration — speak noticeably
  quicker than a slow documentary pace, energetic and clear, short pauses
  only”.
Both styles are also stored durably in `voice-settings.json` under
`presets.gemini.Ludo` (`long` / `short`); Ludo's per-voice default stays
the long (v9) style.

**Two providers need the local server:** Fish Audio and Microsoft Azure
Speech cannot be called directly from a browser (Fish: CORS not verified;
Azure: REST synthesis from a browser is not documented). For those, the
UI shows a banner with one command:

```bash
python3 server.py            # http://127.0.0.1:8000/
```

Open the UI through that address (or keep the file open — the banner
tells you when the server is running). The key travels to the local
server only, which forwards it to the provider — it is never written to
disk or logged.

## Quick start — CLI (AI agents & terminal)

Python 3, standard library only — no dependencies to install.

```bash
# Gemini (default) — one-liner
python3 naz_voice_studio.py --text "ফেব্রুয়ারি ২০১৬। বৃহস্পতিবার। ঢাকায় রাত আটটা।" out.wav

# Another provider
python3 naz_voice_studio.py script.txt out.wav --provider elevenlabs --voice George
python3 naz_voice_studio.py script.txt out.wav --provider azure --voice Pradeep --region centralindia
python3 naz_voice_studio.py script.txt out.wav --provider speechify --voice Ritwik

# Discovery
python3 naz_voice_studio.py --list-providers
python3 naz_voice_studio.py --list-models --provider fish
python3 naz_voice_studio.py --list-voices --provider murf   # live list when a key is set
```

The key comes from `--api-key` or the provider's env var (preferred —
it never appears in shell history):

| Provider | Env var |
|---|---|
| gemini | `GEMINI_API_KEY` |
| elevenlabs | `ELEVENLABS_API_KEY` |
| fish | `FISH_API_KEY` |
| murf | `MURF_API_KEY` |
| speechify | `SPEECHIFY_API_KEY` |
| azure | `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` |

It is never printed or stored.

Useful flags: `--provider`, `--model`, `--voice` (a name like `George`
or `Pradeep`, or a raw voice ID), `--style` (Gemini, one run only),
`--gap` (silence between blocks, default 0.5s), `--max-chars` (default:
the model's limit), `--no-sleep`, `--list-voices`. Run `--help` for
the full list.

## Per-voice settings — like AI Studio, every voice has its own settings

In AI Studio, each voice you pick has its own character — and here, each
voice keeps its **own saved settings, per provider**. Change Ludo's style
and it stays Ludo's; switch to Fenrir and you get Fenrir's own settings,
untouched; switch to ElevenLabs and you get that provider's voices and
settings, untouched. Switching voices or providers never loses another
voice's settings.

- **Web UI:** section 3 shows a **Settings** panel for the voice you
  have selected — only the settings **that provider and model support**:
  Gemini gets style/pace/tone; ElevenLabs gets stability, similarity,
  style and speed (style/speed hidden on v4, which does not support
  them); Fish gets speed/temperature/latency/normalize; Murf gets
  speed/pitch/volume/style; Speechify gets speed/pitch/language; Azure
  gets speed/pitch/style (style from the voice's live StyleList).
  Edits save automatically for that voice only (in this browser's
  localStorage). A **Custom** badge and a "●" mark on the voice list show
  which voices you have customized. **Reset this voice to default**
  restores that voice's built-in settings; **Reset all voices for this
  provider** clears that provider's customizations. The panel also shows
  the exact settings that will be sent to the API.
- **Defaults:** Ludo keeps the v9 documentary style. Every other Gemini
  voice starts with a sensible documentary style built from its published
  AI Studio description (e.g. Fenrir "Excitable" → lively + fast,
  Sulafat "Warm" → warm + slow, Charon "Informative" → precise and
  factual). Other providers start from their documented defaults.
  A voice the tool does not know gets a neutral documentary default.
- **CLI / AI agents:** the same defaults live in `voice-settings.json`
  (`{provider: {voice: {setting: value}}}`, read at runtime; an old flat
  `voices.json` is read as the Gemini section if `voice-settings.json`
  does not exist yet). Set a voice's setting once and reuse it forever:

```bash
python3 naz_voice_studio.py --show-voice Ludo        # inspect a voice
python3 naz_voice_studio.py --set-voice-style Sulafat "warm, gentle narration"
python3 naz_voice_studio.py --set-voice-pace Fenrir fast
python3 naz_voice_studio.py --set-voice-setting elevenlabs George stability=0.7
python3 naz_voice_studio.py --reset-voice Ludo        # back to the built-in default
python3 naz_voice_studio.py --voice-settings my-voices.json script.txt out.wav
```

  `--list-voices` marks customized voices with `*custom`.
  `--style` (Gemini) always wins for one run and never writes to
  `voice-settings.json`. Agents can also edit `voice-settings.json`
  directly — it is plain JSON.

## What you get

- **Voices:** Gemini ships 31 prebuilt voices in the picker, **Ludo** by
  default ("Confident and clear, low pitch" — the documentary voice).
  The `gemini-3.8-flash-tts` model has 40 more preset voices; any voice
  name can be typed into the custom field or passed with `--voice`.
  Note: Ludo works on the 3.8 models and is *not* available on
  `gemini-2.5-flash-preview-tts`. Other providers fetch their voice lists
  **live** when you connect; a bundled list is kept as a fallback if the
  fetch fails.
- **Styles (Gemini):** presets for documentary narration, including the
  v9 documentary style — *"natural human documentary narration,
  middle-aged male voice, deep and resonant, draw out the important and
  emotional words slightly, gentle elongation, speak the rest at a natural
  pace, varied rhythm, expressive intonation, a slight weight in the
  voice"* — plus calm documentary, AI Studio "Narration", plain,
  energetic, slow & solemn. A preset fills in the **selected voice's**
  style — it never touches other voices.
- **Chunking:** long text is split into blocks of at most the model's
  limit (Gemini 1500, ElevenLabs v3/v4 5000, Murf 3000, Speechify 2000,
  Fish/Azure 1500), **never mid-sentence** — splits happen at sentence
  ends (। . ? !). The UI previews the split before generating.
- **Pacing & retries:** the tool waits between calls automatically
  (Gemini 21s, Azure 3s, others 1s); on a 429 it waits 60 seconds and
  retries once.

## API contracts (for AI agents calling a provider directly)

No CLI needed — one HTTP call per block. Every provider returns raw PCM
(s16le, mono) in the formats below; wrap it in a WAV (44-byte RIFF header,
1 channel, 16-bit) and concatenate blocks with a short silence gap.
Chunk at most the model's limit per call, split at sentence ends, never
mid-sentence. On HTTP 429 wait 60s and retry once, then stop.

### Gemini (default)

```
POST https://generativelanguage.googleapis.com/v1beta/interactions?key=<API_KEY>
Content-Type: application/json
```

```json
{
  "model": "gemini-3.8-flash-tts",
  "input": [
    { "type": "user_input", "content": [
      { "type": "text", "text": "<verbatim narration text>",
        "annotations": [{ "type": "speech_metadata", "style": "<speaking style>" }] } ] }
  ],
  "response_format": { "type": "audio" },
  "generation_config": { "speech_config": [{ "voice": "Ludo" }] }
}
```

Rules that matter: **model goes in the JSON body**, not in the URL.
**Style goes in `annotations[].speech_metadata.style`** — it shapes the
delivery and is never read aloud. Do **not** put style directions in the
text, and do **not** use `systemInstruction` (the model returns 400).
**Response:** base64 audio at `steps[]` (type `model_output`) →
`content[]` (type `audio`) → `data`. Decode it as **PCM s16le 24 kHz
mono**. Chunk ≤1500 chars. Sleep 21s between calls.

### ElevenLabs

```
GET  https://api.elevenlabs.io/v2/voices?page_size=100
     Header: xi-api-key: <KEY>
POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=pcm_24000
     Header: xi-api-key: <KEY>
     Body: {"text": "...", "model_id": "eleven_v4",
            "voice_settings": {"stability": 0.5, "similarity_boost": 0.75},
            "language_code": "bn"}
```

Response: raw PCM bytes (s16le, 24 kHz, mono). **v4 models accept only
`stability` + `similarity_boost`** — no style, speed, or SSML.
`style`/`speed` work on v3, multilingual_v2 and flash_v2_5;
`use_speaker_boost` only on multilingual_v2. `language_code` works on
v3/v4 only. Bengali (`bn`) works on v3/v4 only. **Do not offer
`eleven_turbo_v2_5` / `eleven_turbo_v2`** — deprecated, superseded by the
flash models. Free tier cannot use Voice Library voices (402). Chunk
≤5000 chars (multilingual_v2: 10000).

### Fish Audio

```
GET  https://api.fish.audio/model?page_size=100        (filter ?language=bn for Bengali)
     Header: Authorization: Bearer <KEY>
POST https://api.fish.audio/v1/tts
     Header: Authorization: Bearer <KEY>
     Header: model: s3-pro
     Body: {"text": "...", "reference_id": "<voice _id>", "format": "pcm",
            "sample_rate": 44100, "prosody": {"speed": 1},
            "temperature": 0.7, "latency": "balanced", "normalize": true}
```

Response: raw PCM bytes (s16le, **44.1 kHz**, mono). **The model is an
HTTP header, not in the body.** Voice IDs come from `GET /model`
(`_id` → `reference_id`). Do not offer `s1` (retires 2026-12-31) or
`speech-1.5/1.6` (do not exist). Browser calls are not verified — go
through the local server. Chunk ≤1500 chars.

### Murf

```
GET  https://api.murf.ai/v1/speech/voices?model=gen3
     Header: api-key: <KEY>
POST https://api.murf.ai/v1/speech/generate
     Header: api-key: <KEY>
     Body: {"text": "...", "voiceId": "<id>", "locale": "bn-IN",
            "modelVersion": "GEN3", "format": "PCM", "sampleRate": 24000,
            "encodeAsBase64": true, "rate": 0, "pitch": 0, "volumeOffset": 0,
            "style": "Conversational"}
```

Response: JSON `{encodedAudio: "<base64 PCM>"}` (or `audioFile` URL,
valid 72h). `rate`/`pitch`/`volumeOffset` are −50…+50. Gen 3 has 20+
styles; Falcon 2.1 is Conversational only. **Max 3,000 chars/request.**
Bengali voices: Debarati (F), Subhankar (M), locale `bn-IN`.

### Speechify

```
GET  https://api.speechify.ai/v1/voices
     Header: Authorization: Bearer <KEY>
POST https://api.speechify.ai/v1/audio/speech
     Header: Authorization: Bearer <KEY>
     Body: {"input": "<text or SSML>", "voice_id": "ritwik",
            "model": "simba-3.5", "language": "bn",
            "output_format": "pcm_24000"}
```

Response: JSON `{audio_data: "<base64 PCM>"}`. Speed/pitch go in as SSML
`<prosody rate="..." pitch="...">` — **Simba 3 models accept pitch but
do not apply it**. Set `model: "simba-3.5"` explicitly (the default is
simba-3.0). **Max 2,000 spoken chars/request** (raw input ≤20,000).
Every catalog voice can speak every language on Simba 3.5. Bengali
staff picks: Ritwik (M), Tiyasha (F), Laboni (F).

### Microsoft Azure Speech

```
GET  https://{region}.tts.speech.microsoft.com/cognitiveservices/voices/list
     Header: Ocp-Apim-Subscription-Key: <KEY>
POST https://{region}.tts.speech.microsoft.com/cognitiveservices/v1
     Header: Ocp-Apim-Subscription-Key: <KEY>
     Header: Content-Type: application/ssml+xml
     Header: X-Microsoft-OutputFormat: raw-24khz-16bit-mono-pcm
     Body: <speak version="1.0" xml:lang="bn-BD"><voice name="bn-BD-NabanitaNeural">
           <prosody rate="+0%" pitch="+0st">...</prosody></voice></speak>
```

Response: raw PCM bytes (s16le, 24 kHz, mono). **Region must match the
resource's region.** No published per-request character cap; max 10 min
audio per request. F0 rate: 20 transactions/60s. Voice styles come from
the voice's `StyleList` (`<mstts:express-as style="...">`). REST
synthesis from a browser is not documented — go through the local
server. Bengali: `bn-BD-NabanitaNeural` (F), `bn-BD-PradeepNeural` (M),
`bn-IN-TanishaaNeural` (F).

## Free-tier limits

| Provider | Free tier |
|---|---|
| Gemini | 10 requests/day, ~3/min. No billing, no card. |
| ElevenLabs | 10,000 credits/mo (~10 min), non-commercial, attribution. |
| Fish Audio | s3-pro-free $0, fair-use, through 2026-12-31. |
| Murf | Free trial 100,000 characters. |
| Speechify | 500,000 chars/mo, no card, commercial use allowed. |
| Azure | F0: 0.5M Neural chars/mo. |

A long script costs several requests (one per chunk) — check the chunk
preview before generating. If you hit a daily limit, wait until it
resets, switch providers, or use AI Studio.

## providers.json — one file to update

All provider/model definitions live in **`providers.json`** (one file):
endpoints, auth scheme, models + limits, settings schema, free-tier
notes, and the bundled voice fallback lists. The CLI reads it directly.
The browser cannot fetch a local JSON file from a `file://` page, so the
UI loads a generated copy, `providers-data.js`.

**To add or update a provider:**

1. Edit `providers.json`.
2. Run `python3 tools/sync-providers-data.py` (regenerates
   `providers-data.js`; `--check` verifies they match).
3. If the provider needs a new request shape, add an adapter in
   `app.js` (`synthesize*`) and `naz_voice_studio.py`
   (`synthesize_*`), following the existing ones.
4. Run the tests (below) and update this README's provider table.

## Local server

Required for Fish Audio and Azure Speech; optional for the rest (it
serves the UI and proxies API calls through localhost):

```bash
python3 server.py            # http://127.0.0.1:8000/
python3 server.py --port 8080
```

Endpoints: `GET /api/ping` (health check), `POST /api/proxy` (generic
provider proxy — the UI sends `{provider, method, path, headers, body}`
plus the key in the `X-Api-Key` header and the region in
`X-Api-Region`; the server applies the provider's auth scheme from
`providers.json` and forwards it), `POST /api/interactions` (legacy
Gemini alias). The key is never written to disk or logged.

## Tests

No real keys needed — the CLI and UI tests run against a local stub
server that mimics every provider's endpoints.

```bash
python3 tests/stub-test.py    # CLI: all 6 providers, request shapes, live voice lists (21 checks)
python3 tests/proxy-test.py   # server.py: /api/ping, /api/proxy for Fish + Azure, error paths (10 checks)
cd tests/ui && npm install && node test-ui.mjs   # Playwright UI matrix: every provider's
                                                 # connect -> voices -> settings -> generate -> WAV
                                                 # download, error + fallback states,
                                                 # responsive screenshots (33 checks)
```

Screenshots land in `tests/ui/shots/` (desktop 1280px + mobile 390px).

## Troubleshooting

| Problem | Fix |
|---|---|
| `400 Bad Request` | Check the model name and voice. Ludo needs a 3.8 model. |
| `401` / `403` | The key is missing, wrong, or not enabled for the model. Re-paste it in section 1. For Azure, also check the region. |
| `402` | Payment required — that voice/model is not on the free tier. |
| `429` | Rate/quota limit. The tool retries once after 60s; otherwise wait, or switch providers. |
| `No audio in API response` | The model refused the text (or returned an unexpected shape). Shorten the block and retry. |
| Network error in the browser | Your browser/network blocks direct calls — run `python3 server.py`. For Fish/Azure the server is required, not optional. |
| Voice sounds "thin" vs AI Studio | The Gemini API voice and the web-UI voice are the same model and voice, but the delivery differs slightly. For the closest match to AI Studio's Narration style, use the **documentary (v9)** or **AI Studio "Narration"** style preset. |

## Files

| File | What it is |
|---|---|
| `index.html` | The web UI (open it — no install) |
| `app.js` | UI logic: provider engine, chunking, API calls, WAV building, playback, per-voice settings |
| `providers-data.js` | Generated browser copy of `providers.json` (do not edit by hand) |
| `styles.css` | UI styling |
| `providers.json` | **The** provider registry: endpoints, models, limits, settings, bundled voices |
| `voice-settings.json` | Per-voice settings (`{provider: {voice: {setting: value}}}`) — read by the CLI; also holds the Ludo presets under `presets.gemini.Ludo` (`long` / `short`) |
| `naz_voice_studio.py` | CLI for terminal users and AI agents |
| `server.py` | Local server + generic provider proxy |
| `tools/sync-providers-data.py` | Regenerates `providers-data.js` from `providers.json` |
| `tests/stub-test.py` | CLI tests against a stub provider server |
| `tests/proxy-test.py` | Proxy tests for `server.py` |
| `tests/ui/test-ui.mjs` | Playwright UI test matrix (mocked APIs) |
| `README.md` | This file |
| `LICENSE` | MIT |

## License

MIT — see `LICENSE`. Use it, fork it, build on it.
