// GENERATED — do not edit by hand. Edit providers.json, then run:
//   python3 tools/sync-providers-data.py
// This file is the browser copy of providers.json (file:// pages cannot
// fetch a local JSON file). The CLI reads providers.json directly.
const PROVIDERS = {
  "version": 1,
  "updated": "2026-12-08",
  "notes": "Naz Voice Studio provider registry. ONE file: edit this file to add/update a provider, then run tools/sync-providers-data.py to regenerate providers-data.js (the copy the browser UI loads). The CLI reads this file directly. Settings schema: type textarea|select|slider|boolean; a setting with a 'models' list is shown only for those models. cors: 'direct' = browser calls the provider directly; 'proxy' = always via the local server (server.py). Excluded providers (verified dead/incompatible, 2026-12-08): OpenAI TTS (all models deprecated, shutdown 2027-01-06), Google Cloud TTS (API-key auth rejected with 401 — OAuth2 service account required), Resemble AI (no confirmed Bengali voice, unverified free tier, synthesis CORS-blocked), PlayHT (shut down 2025-12-31).",
  "providers": [
    {
      "id": "gemini",
      "name": "Google Gemini",
      "short": "Gemini",
      "tagline": "Free Gemini TTS — Ludo + 30 voices, with speaking-style control.",
      "keyLabel": "Gemini API key",
      "keyUrl": "https://aistudio.google.com/apikey",
      "keyHelp": "Free key from AI Studio — no billing, no credit card.",
      "envVar": "GEMINI_API_KEY",
      "auth": {
        "type": "query",
        "param": "key"
      },
      "baseUrl": "https://generativelanguage.googleapis.com",
      "cors": "direct",
      "freeTier": "10 requests/day, ~3/min. No billing, no card.",
      "connectTest": {
        "method": "GET",
        "path": "/v1beta/models",
        "note": "Validates the key without spending TTS quota."
      },
      "defaultModel": "gemini-3.8-flash-tts",
      "models": [
        {
          "id": "gemini-3.8-flash-tts",
          "label": "Gemini 3.8 Flash TTS (recommended)",
          "maxChars": 1500,
          "notes": "Ludo works here. Default for narration."
        },
        {
          "id": "gemini-3.8-flash-lite-tts",
          "label": "Gemini 3.8 Flash Lite TTS",
          "maxChars": 1500,
          "notes": "Ludo works here. Faster, lighter."
        },
        {
          "id": "gemini-2.5-flash-preview-tts",
          "label": "Gemini 2.5 Flash Preview TTS",
          "maxChars": 1500,
          "notes": "Ludo does NOT exist on this model. The other 30 voices do."
        }
      ],
      "voicesEndpoint": {
        "method": "GET",
        "path": null,
        "note": "No voices-list endpoint — the bundled 31-voice catalog is the list."
      },
      "tts": {
        "method": "POST",
        "path": "/v1beta/interactions",
        "sampleRate": 24000,
        "response": "json-pcm",
        "note": "Returns JSON with base64 PCM (s16le, 24kHz, mono)."
      },
      "sleepSec": 21,
      "retry429Sec": 60,
      "settings": [
        {
          "key": "style",
          "type": "textarea",
          "label": "Speaking style",
          "rows": 3,
          "placeholder": "e.g. natural human documentary narration, middle-aged male voice, deep and resonant…"
        },
        {
          "key": "pace",
          "type": "select",
          "label": "Pace",
          "options": [
            [
              "very-slow",
              "Very slow"
            ],
            [
              "slow",
              "Slow"
            ],
            [
              "natural",
              "Natural"
            ],
            [
              "fast",
              "Fast"
            ],
            [
              "very-fast",
              "Very fast"
            ]
          ]
        },
        {
          "key": "tone",
          "type": "textarea",
          "label": "Tone notes (optional)",
          "rows": 2,
          "placeholder": "e.g. warm, serious, upbeat…"
        }
      ],
      "bundledVoices": [
        {
          "name": "Ludo",
          "description": "Bengali documentary narration",
          "style": "natural human documentary narration, middle-aged male voice, deep and resonant, draw out the important and emotional words slightly, gentle elongation, speak the rest at a natural pace, varied rhythm, expressive intonation, a slight weight in the voice",
          "pace": "natural",
          "tone": "",
          "models": [
            "gemini-3.8-flash-tts",
            "gemini-3.8-flash-lite-tts"
          ]
        },
        {
          "name": "Achernar",
          "description": "Gemini voice",
          "style": "soft, gentle documentary narration, quiet calm delivery, warm soothing tone, gentle emphasis",
          "pace": "slow",
          "tone": ""
        },
        {
          "name": "Achird",
          "description": "Gemini voice",
          "style": "friendly documentary narration, warm approachable delivery, conversational tone, clear and inviting",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Algenib",
          "description": "Gemini voice",
          "style": "documentary narration with a gravelly textured voice, steady delivery, low resonant tone, calm authority",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Algieba",
          "description": "Gemini voice",
          "style": "smooth documentary narration, fluid effortless delivery, polished calm tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Alnilam",
          "description": "Gemini voice",
          "style": "firm documentary narration, steady confident delivery, clear decisive tone, strong emphasis on key facts",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Aoede",
          "description": "Gemini voice",
          "style": "breezy documentary narration, light effortless delivery, fresh airy tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Autonoe",
          "description": "Gemini voice",
          "style": "bright documentary narration, clear lively delivery, crisp articulate tone",
          "pace": "fast",
          "tone": ""
        },
        {
          "name": "Callirrhoe",
          "description": "Gemini voice",
          "style": "easy-going documentary narration, relaxed conversational delivery, warm approachable tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Charon",
          "description": "Gemini voice",
          "style": "informative documentary narration, clear precise delivery, neutral authoritative tone, emphasis on facts",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Despina",
          "description": "Gemini voice",
          "style": "smooth documentary narration, fluid effortless delivery, calm polished tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Enceladus",
          "description": "Gemini voice",
          "style": "documentary narration with a soft breathy voice, gentle intimate delivery, quiet warm tone",
          "pace": "slow",
          "tone": ""
        },
        {
          "name": "Erinome",
          "description": "Gemini voice",
          "style": "clear documentary narration, crisp articulate delivery, clean precise tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Fenrir",
          "description": "Gemini voice",
          "style": "lively documentary narration, excitable energetic delivery, animated intonation, enthusiasm",
          "pace": "fast",
          "tone": ""
        },
        {
          "name": "Gacrux",
          "description": "Gemini voice",
          "style": "mature documentary narration, seasoned authoritative delivery, deep calm gravitas",
          "pace": "slow",
          "tone": ""
        },
        {
          "name": "Iapetus",
          "description": "Gemini voice",
          "style": "clear documentary narration, precise articulate delivery, calm steady tone, trustworthy and transparent",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Kore",
          "description": "Gemini voice",
          "style": "firm documentary narration, steady resolute delivery, clear confident tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Laomedeia",
          "description": "Gemini voice",
          "style": "upbeat documentary narration, bright cheerful delivery, positive energetic tone",
          "pace": "fast",
          "tone": ""
        },
        {
          "name": "Leda",
          "description": "Gemini voice",
          "style": "youthful documentary narration, fresh bright delivery, clear energetic tone",
          "pace": "fast",
          "tone": ""
        },
        {
          "name": "Orus",
          "description": "Gemini voice",
          "style": "firm documentary narration, steady confident delivery, decisive clear tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Puck",
          "description": "Gemini voice",
          "style": "upbeat documentary narration, playful lively delivery, bright animated tone",
          "pace": "fast",
          "tone": ""
        },
        {
          "name": "Pulcherrima",
          "description": "Gemini voice",
          "style": "forward documentary narration, direct confident delivery, clear assertive tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Rasalgethi",
          "description": "Gemini voice",
          "style": "informative documentary narration, clear knowledgeable delivery, precise emphasis on facts",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Sadachbia",
          "description": "Gemini voice",
          "style": "lively documentary narration, animated expressive delivery, warm enthusiastic tone",
          "pace": "fast",
          "tone": ""
        },
        {
          "name": "Sadaltager",
          "description": "Gemini voice",
          "style": "knowledgeable documentary narration, wise measured delivery, calm authoritative tone, emphasis on insight",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Schedar",
          "description": "Gemini voice",
          "style": "even documentary narration, balanced steady delivery, calm neutral tone",
          "pace": "slow",
          "tone": ""
        },
        {
          "name": "Sulafat",
          "description": "Gemini voice",
          "style": "warm documentary narration, gentle inviting delivery, rich warm tone",
          "pace": "slow",
          "tone": ""
        },
        {
          "name": "Umbriel",
          "description": "Gemini voice",
          "style": "easy-going documentary narration, relaxed conversational delivery, calm friendly tone",
          "pace": "natural",
          "tone": ""
        },
        {
          "name": "Vindemiatrix",
          "description": "Gemini voice",
          "style": "gentle documentary narration, soft kind delivery, calm soothing tone",
          "pace": "slow",
          "tone": ""
        },
        {
          "name": "Zephyr",
          "description": "Gemini voice",
          "style": "bright documentary narration, clear fresh delivery, crisp cheerful tone",
          "pace": "fast",
          "tone": ""
        },
        {
          "name": "Zubenelgenubi",
          "description": "Gemini voice",
          "style": "casual documentary narration, relaxed conversational delivery, friendly informal tone",
          "pace": "natural",
          "tone": ""
        }
      ]
    },
    {
      "id": "elevenlabs",
      "name": "ElevenLabs",
      "short": "ElevenLabs",
      "tagline": "Natural voices, 90+ languages — Bengali on the v3/v4 models.",
      "keyLabel": "ElevenLabs API key",
      "keyUrl": "https://elevenlabs.io/app/settings/api-keys",
      "keyHelp": "Dashboard → Settings → API keys. Free tier: 10,000 credits/month (~10 min), non-commercial.",
      "envVar": "ELEVENLABS_API_KEY",
      "auth": {
        "type": "header",
        "header": "xi-api-key"
      },
      "baseUrl": "https://api.elevenlabs.io",
      "cors": "direct",
      "freeTier": "10,000 credits/month (~10 min). API access included on Free. Free cannot use Voice Library voices.",
      "connectTest": {
        "method": "GET",
        "path": "/v2/voices",
        "note": "Voices list also validates the key."
      },
      "defaultModel": "eleven_v4",
      "models": [
        {
          "id": "eleven_v4",
          "label": "Eleven v4 (flagship)",
          "maxChars": 5000,
          "notes": "90+ languages incl. Bengali. Only stability + similarity_boost are supported — no style, speed or SSML."
        },
        {
          "id": "eleven_v4_turbo",
          "label": "Eleven v4 Turbo",
          "maxChars": 5000,
          "notes": "Faster v4. Same limits as v4: only stability + similarity_boost."
        },
        {
          "id": "eleven_v3",
          "label": "Eleven v3",
          "maxChars": 5000,
          "notes": "70+ languages incl. Bengali. Full voice settings (stability, similarity, style, speed)."
        },
        {
          "id": "eleven_flash_v2_5",
          "label": "Eleven Flash v2.5",
          "maxChars": 5000,
          "notes": "32 languages, 40,000 chars/request max. NO Bengali. Full voice settings."
        },
        {
          "id": "eleven_multilingual_v2",
          "label": "Eleven Multilingual v2",
          "maxChars": 10000,
          "notes": "29 languages, 10,000 chars/request max. NO Bengali. Full voice settings + speaker boost."
        }
      ],
      "voicesEndpoint": {
        "method": "GET",
        "path": "/v2/voices?page_size=100",
        "note": "Paginated; follow next_page_token. Each voice has voice_id, name, category, labels."
      },
      "tts": {
        "method": "POST",
        "path": "/v1/text-to-speech/{voice_id}?output_format=pcm_24000",
        "sampleRate": 24000,
        "response": "raw-pcm",
        "note": "Returns raw PCM bytes (s16le, 24kHz, mono). Body: text, model_id, voice_settings, language_code (v3/v4 only)."
      },
      "sleepSec": 1,
      "retry429Sec": 60,
      "settings": [
        {
          "key": "stability",
          "type": "slider",
          "label": "Stability",
          "min": 0,
          "max": 1,
          "step": 0.05,
          "default": 0.5,
          "note": "Higher = more consistent, less expressive."
        },
        {
          "key": "similarity_boost",
          "type": "slider",
          "label": "Similarity boost",
          "min": 0,
          "max": 1,
          "step": 0.05,
          "default": 0.75,
          "note": "Higher = closer to the original voice."
        },
        {
          "key": "style",
          "type": "slider",
          "label": "Style exaggeration",
          "min": 0,
          "max": 1,
          "step": 0.05,
          "default": 0,
          "models": [
            "eleven_v3",
            "eleven_multilingual_v2",
            "eleven_flash_v2_5"
          ],
          "note": "Not supported on v4 models — hidden there."
        },
        {
          "key": "speed",
          "type": "slider",
          "label": "Speed",
          "min": 0.25,
          "max": 4,
          "step": 0.05,
          "default": 1,
          "models": [
            "eleven_v3",
            "eleven_multilingual_v2",
            "eleven_flash_v2_5"
          ],
          "note": "REST API range 0.25–4.0. Not supported on v4 models — hidden there."
        },
        {
          "key": "use_speaker_boost",
          "type": "boolean",
          "label": "Speaker boost",
          "default": true,
          "models": [
            "eleven_multilingual_v2"
          ],
          "note": "Not available on v3/v4. Shown only for Multilingual v2."
        },
        {
          "key": "language_code",
          "type": "select",
          "label": "Language",
          "options": [
            [
              "",
              "Auto-detect"
            ],
            [
              "bn",
              "Bengali (bn)"
            ],
            [
              "en",
              "English (en)"
            ]
          ],
          "models": [
            "eleven_v4",
            "eleven_v4_turbo",
            "eleven_v3"
          ],
          "note": "Only v3/v4 support language_code. Leave on Auto unless the voice reads the wrong language."
        }
      ],
      "bundledVoices": [
        {
          "name": "George",
          "voice_id": "JBFqnCBsd6RMkjVDRZzb",
          "description": "Premade voice (male). Live fetch shows the full list."
        },
        {
          "name": "Sarah",
          "voice_id": "EXAVITQu4vr4xnSDxMaL",
          "description": "Premade voice (female). Live fetch shows the full list."
        },
        {
          "name": "Daniel",
          "voice_id": "onwK4e9ZLuTAKqWW03F9",
          "description": "Premade voice (male). Live fetch shows the full list."
        }
      ]
    },
    {
      "id": "fish",
      "name": "Fish Audio",
      "short": "Fish Audio",
      "tagline": "Fish Speech S3 — strong Bengali (Tier 2 Fluent), named Bengali voices.",
      "keyLabel": "Fish Audio API key",
      "keyUrl": "https://fish.audio/app/developers/get-started/",
      "keyHelp": "Dashboard → API keys. Keys look like sk-fish-…",
      "envVar": "FISH_API_KEY",
      "auth": {
        "type": "header",
        "header": "Authorization",
        "prefix": "Bearer "
      },
      "baseUrl": "https://api.fish.audio",
      "cors": "proxy",
      "corsNote": "Browser calls are not verified — this provider always goes through the local server (python3 server.py).",
      "freeTier": "s3-pro-free model is $0 (fair-use, launch offer through 2026-12-31). Paid s3-pro $15/1M UTF-8 bytes.",
      "connectTest": {
        "method": "GET",
        "path": "/apikey/self",
        "note": "Validates the key; the voices list is fetched right after."
      },
      "defaultModel": "s3-pro",
      "models": [
        {
          "id": "s3-pro",
          "label": "S3 Pro (recommended)",
          "maxChars": 1500,
          "notes": "Best quality. Bengali Tier 2 Fluent. $15/1M bytes."
        },
        {
          "id": "s3-pro-free",
          "label": "S3 Pro Free",
          "maxChars": 1500,
          "notes": "$0 fair-use through 2026-12-31. No low-latency option."
        },
        {
          "id": "drama-3",
          "label": "Drama 3",
          "maxChars": 1500,
          "notes": "Expressive/drama. $50/1M bytes (launch $10/M through 2026-12-14)."
        },
        {
          "id": "s2.1-pro",
          "label": "S2.1 Pro",
          "maxChars": 1500,
          "notes": "Previous-gen pro model."
        },
        {
          "id": "s2-pro",
          "label": "S2 Pro",
          "maxChars": 1500,
          "notes": "Previous-gen pro model."
        }
      ],
      "voicesEndpoint": {
        "method": "GET",
        "path": "/model?language=bn&page_size=100",
        "note": "Filter language=bn for Bengali voices. Response items have _id (use as reference_id), title, languages."
      },
      "tts": {
        "method": "POST",
        "path": "/v1/tts",
        "sampleRate": 44100,
        "response": "raw-pcm",
        "note": "Model is sent as an HTTP header (model: <id>), not in the body. Body: text, reference_id, format pcm, sample_rate 44100. Returns raw PCM bytes (s16le, 44.1kHz, mono)."
      },
      "sleepSec": 1,
      "retry429Sec": 60,
      "settings": [
        {
          "key": "speed",
          "type": "slider",
          "label": "Speed",
          "min": 0.5,
          "max": 2,
          "step": 0.05,
          "default": 1,
          "note": "prosody.speed, 0.5–2."
        },
        {
          "key": "temperature",
          "type": "slider",
          "label": "Temperature",
          "min": 0,
          "max": 1,
          "step": 0.05,
          "default": 0.7,
          "note": "Higher = more variation."
        },
        {
          "key": "latency",
          "type": "select",
          "label": "Latency",
          "options": [
            [
              "balanced",
              "Balanced"
            ],
            [
              "normal",
              "Normal"
            ],
            [
              "low",
              "Low (not on s3-pro-free)"
            ]
          ],
          "models": [
            "s3-pro",
            "drama-3",
            "s2.1-pro",
            "s2-pro"
          ],
          "note": "Low latency is not available on s3-pro-free — hidden there."
        },
        {
          "key": "normalize",
          "type": "boolean",
          "label": "Normalize text",
          "default": true,
          "note": "Fish normalizes numbers/dates before synthesis."
        }
      ],
      "bundledVoices": [],
      "bundledVoicesNote": "No bundled fallback — Fish voice IDs must be fetched live (GET /model). Connect first; Bengali voices include রাফি (Rafi) and তানভীর (Tanvir)."
    },
    {
      "id": "murf",
      "name": "Murf AI",
      "short": "Murf",
      "tagline": "Studio voiceover — Gen 3, with real Bengali voices (Debarati, Subhankar).",
      "keyLabel": "Murf API key",
      "keyUrl": "https://murf.ai/api",
      "keyHelp": "Murf API Dashboard → create a key. Free trial: 100,000 characters.",
      "envVar": "MURF_API_KEY",
      "auth": {
        "type": "header",
        "header": "api-key"
      },
      "baseUrl": "https://api.murf.ai",
      "cors": "direct",
      "freeTier": "Free trial 100,000 characters. PAYG $0.03/1,000 chars (min $2).",
      "connectTest": {
        "method": "GET",
        "path": "/v1/speech/voices?model=gen3",
        "note": "Voices list also validates the key."
      },
      "defaultModel": "gen3",
      "models": [
        {
          "id": "gen3",
          "label": "Gen 3 — studio voiceover (recommended)",
          "maxChars": 3000,
          "notes": "Full settings incl. 20+ styles. Max 3,000 chars/request."
        },
        {
          "id": "falcon-2.1",
          "label": "Falcon 2.1 — streaming",
          "maxChars": 3000,
          "notes": "Realtime model. Style is fixed to Conversational."
        }
      ],
      "voicesEndpoint": {
        "method": "GET",
        "path": "/v1/speech/voices?model=gen3",
        "note": "Pass model=gen3 or model=falcon-2.1. Response is an array: voiceId, displayName, gender, locale, supportedLocales."
      },
      "tts": {
        "method": "POST",
        "path": "/v1/speech/generate",
        "sampleRate": 24000,
        "response": "json-base64-pcm",
        "note": "Body: text, voiceId, locale, modelVersion GEN3/FALCON, format PCM, sampleRate 24000, encodeAsBase64 true. Response: encodedAudio (base64 PCM, s16le 24kHz mono) or audioFile URL (valid 72h)."
      },
      "sleepSec": 1,
      "retry429Sec": 60,
      "settings": [
        {
          "key": "rate",
          "type": "slider",
          "label": "Speed",
          "min": -50,
          "max": 50,
          "step": 1,
          "default": 0,
          "note": "−50 (slower) to +50 (faster)."
        },
        {
          "key": "pitch",
          "type": "slider",
          "label": "Pitch",
          "min": -50,
          "max": 50,
          "step": 1,
          "default": 0,
          "note": "−50 (lower) to +50 (higher)."
        },
        {
          "key": "volume",
          "type": "slider",
          "label": "Volume",
          "min": -50,
          "max": 50,
          "step": 1,
          "default": 0,
          "note": "volumeOffset, −50 to +50."
        },
        {
          "key": "style",
          "type": "select",
          "label": "Style",
          "options": [
            [
              "Conversational",
              "Conversational"
            ],
            [
              "Promotional",
              "Promotional"
            ],
            [
              "Newscast",
              "Newscast"
            ],
            [
              "Inspirational",
              "Inspirational"
            ]
          ],
          "models": [
            "gen3"
          ],
          "note": "Gen 3 has 20+ styles; these four are the verified common ones — type any other style name in the custom field. Falcon 2.1 is Conversational only."
        },
        {
          "key": "style_custom",
          "type": "text",
          "label": "Custom style name (optional)",
          "placeholder": "e.g. Narration",
          "models": [
            "gen3"
          ],
          "note": "Overrides the style dropdown when filled in."
        }
      ],
      "bundledVoices": [
        {
          "name": "Debarati",
          "voice_id": "Debarati",
          "description": "Bengali (bn-IN), female.",
          "locale": "bn-IN",
          "models": [
            "falcon-2.1"
          ]
        },
        {
          "name": "Subhankar",
          "voice_id": "Subhankar",
          "description": "Bengali (bn-IN), male.",
          "locale": "bn-IN",
          "models": [
            "falcon-2.1"
          ]
        }
      ],
      "bundledVoicesNote": "Falcon 2.1 IDs are plain names, so these two Bengali voices work offline. Gen 3 IDs are locale-prefixed and must be fetched live."
    },
    {
      "id": "speechify",
      "name": "Speechify",
      "short": "Speechify",
      "tagline": "Simba 3.5 — 48 languages, every voice speaks Bengali. Biggest free tier.",
      "keyLabel": "Speechify API key",
      "keyUrl": "https://platform.speechify.ai/",
      "keyHelp": "platform.speechify.ai → API Keys. Free tier: 500,000 chars/month, no credit card.",
      "envVar": "SPEECHIFY_API_KEY",
      "auth": {
        "type": "header",
        "header": "Authorization",
        "prefix": "Bearer "
      },
      "baseUrl": "https://api.speechify.ai",
      "cors": "direct",
      "corsNote": "Direct browser calls are verified to work, but Speechify's docs recommend a server proxy — the key is visible in the page if you call directly.",
      "freeTier": "500,000 chars/month, no credit card, API access included, commercial use allowed.",
      "connectTest": {
        "method": "GET",
        "path": "/v1/voices",
        "note": "Voices list also validates the key."
      },
      "defaultModel": "simba-3.5",
      "models": [
        {
          "id": "simba-3.5",
          "label": "Simba 3.5 (recommended)",
          "maxChars": 2000,
          "notes": "48 languages incl. Bengali. Every catalog voice can speak every language."
        },
        {
          "id": "simba-3.2",
          "label": "Simba 3.2",
          "maxChars": 2000,
          "notes": "Previous model."
        },
        {
          "id": "simba-3.0",
          "label": "Simba 3.0",
          "maxChars": 2000,
          "notes": "Default model in the API. Previous generation."
        }
      ],
      "voicesEndpoint": {
        "method": "GET",
        "path": "/v1/voices",
        "note": "Filters type/locale/gender/model; cursor pagination — follow next_cursor."
      },
      "tts": {
        "method": "POST",
        "path": "/v1/audio/speech",
        "sampleRate": 24000,
        "response": "json-base64-pcm",
        "note": "Body: input (text or SSML), voice_id, model, language, output_format pcm_24000. Max 2,000 spoken chars/request (raw input ≤20,000). Response: audio_data (base64 PCM, s16le 24kHz mono)."
      },
      "sleepSec": 1,
      "retry429Sec": 60,
      "settings": [
        {
          "key": "rate",
          "type": "select",
          "label": "Speed",
          "options": [
            [
              "x-slow",
              "Very slow"
            ],
            [
              "slow",
              "Slow"
            ],
            [
              "medium",
              "Medium"
            ],
            [
              "fast",
              "Fast"
            ],
            [
              "x-fast",
              "Very fast"
            ]
          ],
          "note": "Sent as SSML <prosody rate>. Pitch/volume tags are accepted but NOT applied by Simba 3 models."
        },
        {
          "key": "pitch",
          "type": "slider",
          "label": "Pitch (semitones)",
          "min": -6,
          "max": 6,
          "step": 1,
          "default": 0,
          "note": "Sent as SSML <prosody pitch>. Note: Simba 3 models accept pitch but do not apply it — kept for when a model does."
        },
        {
          "key": "language",
          "type": "select",
          "label": "Language",
          "options": [
            [
              "bn",
              "Bengali (bn)"
            ],
            [
              "bn-IN",
              "Bengali, India (bn-IN)"
            ],
            [
              "en-US",
              "English, US (en-US)"
            ],
            [
              "",
              "Auto (voice locale)"
            ]
          ]
        }
      ],
      "bundledVoices": [
        {
          "name": "Ritwik",
          "voice_id": "ritwik",
          "description": "Bengali staff pick (bn-IN), male.",
          "locale": "bn-IN"
        },
        {
          "name": "Tiyasha",
          "voice_id": "tiyasha",
          "description": "Bengali staff pick (bn-IN), female.",
          "locale": "bn-IN"
        },
        {
          "name": "Laboni",
          "voice_id": "laboni",
          "description": "Bengali staff pick (bn-IN), female.",
          "locale": "bn-IN"
        },
        {
          "name": "George",
          "voice_id": "george",
          "description": "Popular voice, male."
        },
        {
          "name": "Henry",
          "voice_id": "henry",
          "description": "Popular voice, male."
        },
        {
          "name": "Carly",
          "voice_id": "carly",
          "description": "Popular voice, female."
        },
        {
          "name": "Sabrina",
          "voice_id": "sabrina",
          "description": "Popular voice, female."
        }
      ]
    },
    {
      "id": "azure",
      "name": "Microsoft Azure Speech",
      "short": "Azure",
      "tagline": "The ONLY provider with Bangladesh Bengali (bn-BD) voices.",
      "keyLabel": "Azure Speech resource key",
      "keyUrl": "https://portal.azure.com/",
      "keyHelp": "Azure portal → create a Speech resource → Keys and Endpoint page: copy the key AND the region.",
      "envVar": "AZURE_SPEECH_KEY",
      "envVarExtra": "AZURE_SPEECH_REGION",
      "auth": {
        "type": "header",
        "header": "Ocp-Apim-Subscription-Key"
      },
      "baseUrl": "https://{region}.tts.speech.microsoft.com",
      "cors": "proxy",
      "corsNote": "The voices list is proven to work from a browser (Microsoft's own sample), but REST synthesis from a browser is NOT documented — this provider always goes through the local server (python3 server.py).",
      "freeTier": "F0 free tier: 0.5M Neural TTS characters/month. HD voices, Custom Neural Voice and Personal Voice are NOT in F0.",
      "connectTest": {
        "method": "GET",
        "path": "/cognitiveservices/voices/list",
        "note": "Voices list also validates the key + region."
      },
      "defaultModel": "neural",
      "models": [
        {
          "id": "neural",
          "label": "Neural voices (standard)",
          "maxChars": 1500,
          "notes": "Covered by the F0 free tier."
        },
        {
          "id": "neural-hd",
          "label": "Neural HD voices",
          "maxChars": 1500,
          "notes": "Higher fidelity. NOT included in the F0 free tier."
        }
      ],
      "voicesEndpoint": {
        "method": "GET",
        "path": "/cognitiveservices/voices/list",
        "note": "Response array: ShortName (e.g. bn-BD-NabanitaNeural), DisplayName, Gender, Locale, StyleList, VoiceType."
      },
      "tts": {
        "method": "POST",
        "path": "/cognitiveservices/v1",
        "sampleRate": 24000,
        "response": "raw-pcm",
        "note": "SSML body. Header X-Microsoft-OutputFormat: raw-24khz-16bit-mono-pcm. Returns raw PCM bytes (s16le, 24kHz, mono). No published per-request char cap; max 10 min audio per request."
      },
      "sleepSec": 3,
      "retry429Sec": 60,
      "settings": [
        {
          "key": "rate",
          "type": "slider",
          "label": "Speed",
          "min": -30,
          "max": 30,
          "step": 5,
          "default": 0,
          "note": "SSML prosody rate, −30% to +30%."
        },
        {
          "key": "pitch",
          "type": "slider",
          "label": "Pitch",
          "min": -6,
          "max": 6,
          "step": 1,
          "default": 0,
          "note": "SSML prosody pitch, −6 to +6 semitones."
        },
        {
          "key": "style",
          "type": "select",
          "label": "Voice style",
          "options": [],
          "note": "Filled from the voice's StyleList (fetched live). Empty = this voice has no styles."
        }
      ],
      "extraFields": [
        {
          "key": "region",
          "type": "select",
          "label": "Azure region",
          "options": [
            [
              "eastus",
              "East US (eastus)"
            ],
            [
              "westus2",
              "West US 2 (westus2)"
            ],
            [
              "westeurope",
              "West Europe (westeurope)"
            ],
            [
              "southeastasia",
              "Southeast Asia (southeastasia)"
            ],
            [
              "centralindia",
              "Central India (centralindia)"
            ],
            [
              "japaneast",
              "Japan East (japaneast)"
            ],
            [
              "australiaeast",
              "Australia East (australiaeast)"
            ],
            [
              "uksouth",
              "UK South (uksouth)"
            ]
          ],
          "note": "Must match the region of your Speech resource."
        }
      ],
      "bundledVoices": [
        {
          "name": "Nabanita",
          "voice_id": "bn-BD-NabanitaNeural",
          "description": "Bangla (Bangladesh), female.",
          "locale": "bn-BD"
        },
        {
          "name": "Pradeep",
          "voice_id": "bn-BD-PradeepNeural",
          "description": "Bangla (Bangladesh), male.",
          "locale": "bn-BD"
        },
        {
          "name": "Tanishaa",
          "voice_id": "bn-IN-TanishaaNeural",
          "description": "Bengali (India), female.",
          "locale": "bn-IN"
        }
      ],
      "bundledVoicesNote": "Verified from Microsoft's official language-support table. bn-IN-BashkarNeural is reported by secondary sources only and is NOT bundled — the live list will show the truth."
    }
  ]
};
