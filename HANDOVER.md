# Naz Voice Studio — HANDOVER

## What this is

Naz Voice Studio turns narration text into natural-sounding voice, using
the AI voice API the user chooses. It is a free, local-first tool with no
install step and no build step.

There are two ways to use it:

- **Web UI** (`index.html`): open the file in a browser, pick a provider,
  pick a model, paste that provider's API key, click Connect, paste
  narration, pick a voice and its settings, click Generate, and download
  one combined WAV file. The key is stored only in the browser's
  localStorage and sent only to that provider's API (or to the local
  server on the user's own machine, for the two providers that need it).
  It is never uploaded anywhere else.
- **CLI** (`naz_voice_studio.py`): the same engine for terminal users and
  AI agents. It reads text (or a text file) and writes a WAV file.

Six providers are supported: Google Gemini (default), ElevenLabs, Fish
Audio, Murf AI, Speechify, and Microsoft Azure Speech. Every provider
has a free tier; keys are free to create; this tool never sets up billing.

Developed by **Naz Neural Labs** — https://nazneurallabs.dev ·
nazneurallabs@gmail.com · https://github.com/3447nazmul. License: MIT.

## How to run it (from a clean checkout)

No install. No dependencies to download for the core tool.

### Web UI

1. Download or clone this repo.
2. Double-click `index.html`. It opens in the browser and works
   standalone — no server, no install.
3. Pick a provider, pick a model, paste that provider's API key, click
   Connect. The key is tested and the live voice list is fetched.
4. Paste narration, pick a voice, click Generate voice, then
   **Download combined WAV** — one mono 16-bit WAV at the provider's
   sample rate (usually 24 kHz).

**Two providers need the local server:** Fish Audio and Microsoft Azure
Speech cannot be called directly from a browser. For those, start the
server first, then open the UI through it:

```bash
python3 server.py            # http://127.0.0.1:8000/
python3 server.py --port 8080
```

The key travels to the local server only, which forwards it to the
provider. It is never written to disk or logged.

### CLI

Python 3, standard library only — no dependencies to install.

```bash
# Gemini (default) — one-liner
python3 naz_voice_studio.py --text "Your narration here." out.wav

# Another provider
python3 naz_voice_studio.py script.txt out.wav --provider elevenlabs --voice George
python3 naz_voice_studio.py script.txt out.wav --provider azure --voice Pradeep --region centralindia
python3 naz_voice_studio.py script.txt out.wav --provider speechify --voice Ritwik

# Discovery
python3 naz_voice_studio.py --list-providers
python3 naz_voice_studio.py --list-models --provider fish
python3 naz_voice_studio.py --list-voices --provider murf   # live list when a key is set
```

The key comes from `--api-key` or the provider's environment variable
(preferred — it never appears in shell history):

| Provider | Env var |
|---|---|
| gemini | `GEMINI_API_KEY` |
| elevenlabs | `ELEVENLABS_API_KEY` |
| fish | `FISH_API_KEY` |
| murf | `MURF_API_KEY` |
| speechify | `SPEECHIFY_API_KEY` |
| azure | `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` |

The key is never printed or stored by the tool.

## Toolchain versions used to build and test it

- Python **3.12.3** (CLI, server, and Python tests; standard library only).
- Node.js **v24.22.1** (only for the Playwright UI test in `tests/ui`).
- No other toolchain is needed. There is no build step and no bundler.

## How the code is organized

| File | What it is |
|---|---|
| `index.html` | The web UI (open it — no install) |
| `app.js` | UI logic: provider engine, chunking, API calls, WAV building, playback, per-voice settings |
| `providers-data.js` | Generated browser copy of `providers.json` (do not edit by hand) |
| `styles.css` | UI styling |
| `providers.json` | **The** provider registry: endpoints, models, limits, settings, bundled voices |
| `voice-settings.json` | Per-voice settings (`{provider: {voice: {setting: value}}}`) — read by the CLI |
| `naz_voice_studio.py` | CLI for terminal users and AI agents |
| `server.py` | Local server + generic provider proxy |
| `tools/sync-providers-data.py` | Regenerates `providers-data.js` from `providers.json` |
| `tests/stub-test.py` | CLI tests against a stub provider server |
| `tests/proxy-test.py` | Proxy tests for `server.py` |
| `tests/ui/test-ui.mjs` | Playwright UI test matrix (mocked APIs) |
| `README.md` | User documentation (full provider tables, API contracts, troubleshooting) |
| `LICENSE` | MIT |

## How to add or update a provider

All provider/model definitions live in **one file: `providers.json`**
(endpoints, auth scheme, models + limits, settings schema, free-tier
notes, bundled voice fallback lists). The CLI reads it directly. The
browser cannot fetch a local JSON file from a `file://` page, so the UI
loads a generated copy, `providers-data.js`.

1. Edit `providers.json`.
2. Run `python3 tools/sync-providers-data.py` (regenerates
   `providers-data.js`; `--check` verifies they match).
3. If the provider needs a new request shape, add an adapter in
   `app.js` (`synthesize*`) and `naz_voice_studio.py`
   (`synthesize_*`), following the existing ones.
4. Run the tests (below) and update the README's provider table.

## How to run the tests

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
Total: 64 checks. `npm install` inside `tests/ui` installs Playwright
(`playwright-core`) for the UI test only; it is not part of the tool
itself and is excluded from the repo by `.gitignore`.

## Honest live-test status (as of 2026-12-08)

- **Google Gemini is the only provider live-tested with a real key.**
  Its default model (`gemini-3.8-flash-tts`) was live-tested in an earlier
  round; a Lite-model live test passed with real audio.
- **The other five providers (ElevenLabs, Fish Audio, Murf, Speechify,
  Azure) are implemented from their official documentation and tested
  against a local stub server — not live-tested with a real key**, because
  no keys were available. The README marks them "Docs + stub only". Do
  not claim they are live-tested until someone runs one with a real key
  and updates the README table.
- Fish Audio and Azure Speech need `python3 server.py` running (see
  above); the other four work from the plain `index.html` file.
- Providers deliberately left out, with reasons in the README: OpenAI
  TTS (service shuts down 2027-01-06), Google Cloud Text-to-Speech
  (API-key auth rejected — needs OAuth2 service account), Resemble AI
  (no confirmed Bengali voice, CORS-blocked), PlayHT (shut down
  2025-12-31).

## Things a new maintainer should know

- **Chunking:** long text is split into blocks of at most the model's
  limit (Gemini 1500, ElevenLabs v3/v4 5000, Murf 3000, Speechify 2000,
  Fish/Azure 1500), never mid-sentence — splits happen at sentence ends.
- **Pacing & retries:** the tool waits between calls automatically
  (Gemini 21s, Azure 3s, others 1s); on HTTP 429 it waits 60 seconds and
  retries once.
- **Per-voice settings:** each voice keeps its own saved settings, per
  provider. Ludo keeps the v9 documentary style. Switching voices or
  providers never loses another voice's settings. The top card also has
  a second one-click preset, "Short Now", which pins Ludo's fast Short
  style; both styles live in `voice-settings.json` under
  `presets.gemini.Ludo` (`long` / `short`).
- **Secrets:** never commit API keys, audio files (`.wav`/`.mp3`), or
  local state. `.gitignore` already excludes them, plus `node_modules/`,
  `__pycache__/`, `.env`, `server.log`, and `tests/ui/dl-*.wav`.
- **Free-tier note:** for bulk Gemini voice work, the AI Studio web UI
  (https://aistudio.google.com/generate-speech) has a higher limit —
  prefer it when it works; use this tool / the API when AI Studio has a
  problem.
