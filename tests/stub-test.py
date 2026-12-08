#!/usr/bin/env python3
"""Stub provider server + CLI test for Naz Voice Studio.

Serves canned responses for every provider's TTS + voices-list endpoints
on localhost, records each request (headers + body) for shape assertions,
then runs naz_voice_studio.py --base-url against it for all 6 providers.

Usage: python3 tests/stub-test.py
Exit 0 = all checks pass.
"""
import base64
import http.server
import json
import math
import os
import struct
import subprocess
import sys
import threading
import urllib.parse
import wave

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CLI = os.path.join(ROOT, "naz_voice_studio.py")
OUTDIR = "/tmp/naz-voice-studio-test"
os.makedirs(OUTDIR, exist_ok=True)

REQUESTS = []  # (path, headers dict, body bytes)


def pcm_bytes(rate, seconds=0.5, freq=440.0):
    n = int(rate * seconds)
    out = bytearray()
    for i in range(n):
        v = int(12000 * math.sin(2 * math.pi * freq * i / rate))
        out += struct.pack("<h", v)
    return bytes(out)


class Stub(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    @property
    def route(self):
        # Path without the query string (auth keys travel in ?key=).
        return urllib.parse.urlparse(self.path).path

    def _record(self, body=b""):
        # Header names are case-insensitive; store them lowercased.
        REQUESTS.append((self.path, {k.lower(): v for k, v in self.headers.items()}, body))

    def _send(self, status, data, ctype="application/octet-stream"):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _json(self, obj, status=200):
        self._send(status, json.dumps(obj).encode(), "application/json")

    def do_GET(self):
        self._record()
        if self.route.startswith("/v1beta/models"):
            return self._json({"models": [{"name": "models/gemini-3.8-flash-tts"}]})
        if self.route.startswith("/v2/voices"):
            return self._json({"voices": [
                {"voice_id": "stub-el-1", "name": "StubGeorge", "category": "premade",
                 "labels": {"accent": "british", "gender": "male"}},
                {"voice_id": "stub-el-2", "name": "StubSarah", "category": "premade",
                 "labels": {"accent": "american", "gender": "female"}},
            ]})
        if self.route.startswith("/model"):
            return self._json([{"_id": "stub-fish-1", "title": "Stub Rafi",
                                "languages": ["bn"]},
                               {"_id": "stub-fish-2", "title": "Stub Tanvir",
                                "languages": ["bn"]}])
        if self.route.startswith("/v1/speech/voices"):
            return self._json([
                {"voiceId": "StubDebarati", "displayName": "Stub Debarati",
                 "gender": "Female", "locale": "bn-IN"},
                {"voiceId": "StubSubhankar", "displayName": "Stub Subhankar",
                 "gender": "Male", "locale": "bn-IN"},
            ])
        if self.route.startswith("/v1/voices"):
            return self._json({"voices": [
                {"id": "stub-sp-1", "display_name": "Stub Ritwik", "gender": "male",
                 "locale": "bn-IN"},
                {"id": "stub-sp-2", "display_name": "Stub Tiyasha", "gender": "female",
                 "locale": "bn-IN"},
            ], "next_cursor": None})
        if self.route.startswith("/cognitiveservices/voices/list"):
            return self._json([
                {"ShortName": "bn-BD-StubNabanita", "DisplayName": "Stub Nabanita",
                 "Gender": "Female", "Locale": "bn-BD", "StyleList": ["newscast", "chat"],
                 "VoiceType": "Neural", "Status": "GA"},
            ])
        self.send_error(404, "no stub for " + self.path)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length else b""
        self._record(body)
        if self.route == "/v1beta/interactions":
            return self._json({"steps": [{"type": "model_output", "content": [
                {"type": "audio", "data": base64.b64encode(pcm_bytes(24000)).decode()},
            ]}]})
        if self.route.startswith("/v1/text-to-speech/"):
            return self._send(200, pcm_bytes(24000))
        if self.route == "/v1/tts":
            return self._send(200, pcm_bytes(44100))
        if self.route == "/v1/speech/generate":
            return self._json({"encodedAudio": base64.b64encode(pcm_bytes(24000)).decode()})
        if self.route == "/v1/audio/speech":
            return self._json({"audio_data": base64.b64encode(pcm_bytes(24000)).decode()})
        if self.route == "/cognitiveservices/v1":
            return self._send(200, pcm_bytes(24000))
        self.send_error(404, "no stub for " + self.path)


def run_cli(args, env=None):
    full_env = dict(os.environ)
    full_env.update(env or {})
    proc = subprocess.run(
        [sys.executable, CLI] + args,
        capture_output=True, text=True, env=full_env, timeout=120)
    return proc


def check_wav(path, expect_rate, expect_min_seconds):
    with wave.open(path, "rb") as w:
        assert w.getnchannels() == 1, f"{path}: not mono"
        assert w.getsampwidth() == 2, f"{path}: not 16-bit"
        assert w.getframerate() == expect_rate, f"{path}: rate {w.getframerate()} != {expect_rate}"
        seconds = w.getnframes() / w.getframerate()
        assert seconds >= expect_min_seconds, f"{path}: {seconds:.2f}s < {expect_min_seconds}s"
    return seconds


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Stub)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{port}"
    failures = []

    def check(name, cond, detail=""):
        print(("PASS " if cond else "FAIL ") + name + (f" — {detail}" if detail and not cond else ""))
        if not cond:
            failures.append(name)

    text = os.path.join(OUTDIR, "narration.txt")
    # Three ~600-char paragraphs: split_blocks merges the first two into
    # one block (~1200 chars) and leaves the third alone -> 2 blocks,
    # 0.5s each + 0.5s gap = 1.5s total.
    para = ("ঢাকায় রাত আটটা। বাংলাদেশ ব্যাংকের অফিস বন্ধ। সুইফট সার্ভারে "
            "ম্যালওয়্যার বসে আছে। পাঁচটি ভুয়া নির্দেশ পাঠানো হয়েছে। "
            "নিউইয়র্ক ফেডের অ্যাকাউন্ট থেকে ডলার সরছে। ঢাকায় কেউ জানে না। "
            "প্রিন্টার বন্ধ করে দেওয়া হয়েছে। সকাল পর্যন্ত কেউ টের পায়নি। "
            "এই গল্পটি একটি ব্যাংক ডাকাতির। " * 2)
    with open(text, "w", encoding="utf-8") as f:
        f.write("\n\n".join([para, para, para]))

    cases = [
        # (provider, model, voice, key env, expected rate, expected blocks, extra args)
        # Block count follows the model's maxChars: 1500 -> 2 blocks, 2000+ -> 1.
        ("gemini", "gemini-3.8-flash-tts", "Ludo", "GEMINI_API_KEY", 24000, 2, []),
        ("elevenlabs", "eleven_v4", "George", "ELEVENLABS_API_KEY", 24000, 1, []),
        ("elevenlabs", "eleven_v3", "George", "ELEVENLABS_API_KEY", 24000, 1, []),
        ("fish", "s3-pro", "Stub Rafi", "FISH_API_KEY", 44100, 2, []),
        ("murf", "gen3", "Debarati", "MURF_API_KEY", 24000, 1, []),
        ("murf", "falcon-2.1", "Debarati", "MURF_API_KEY", 24000, 1, []),
        ("speechify", "simba-3.5", "Ritwik", "SPEECHIFY_API_KEY", 24000, 1, []),
        ("azure", "neural", "Nabanita", "AZURE_SPEECH_KEY", 24000, 2, ["--region", "eastus"]),
    ]
    for provider, model, voice, envvar, rate, expect_blocks, extra in cases:
        out = os.path.join(OUTDIR, f"{provider}-{model}.wav")
        proc = run_cli([
            text, out, "--provider", provider, "--model", model,
            "--voice", voice, "--base-url", base, "--no-sleep",
            "--api-key", "stub-key-123", "--gap", "0.5",
        ] + extra)
        name = f"CLI {provider}/{model} generate"
        if proc.returncode != 0:
            check(name, False, proc.stdout + proc.stderr)
            continue
        try:
            # 0.5s of audio per block + 0.5s gap between blocks.
            expect_seconds = expect_blocks * 0.5 + (expect_blocks - 1) * 0.5
            seconds = check_wav(out, rate, expect_seconds - 0.05)
            check(name, True)
        except AssertionError as exc:
            check(name, False, str(exc))

    # Request-shape assertions (from the recorded stub traffic).
    def find(path_prefix):
        for path, headers, body in REQUESTS:
            if path.startswith(path_prefix):
                return headers, body
        return None, None

    h, b = find("/v1beta/interactions")
    body = json.loads(b.decode()) if b else {}
    check("Gemini request shape",
          h is not None and body.get("model") == "gemini-3.8-flash-tts"
          and body["generation_config"]["speech_config"][0]["voice"] == "Ludo"
          and "speech_metadata" in json.dumps(body),
          str(body)[:200])
    h, b = find("/v1/text-to-speech/")
    check("ElevenLabs request shape",
          h is not None and h.get("xi-api-key") == "stub-key-123"
          and json.loads(b.decode())["model_id"] in ("eleven_v4", "eleven_v3"),
          str(h))
    h, b = find("/v1/tts")
    check("Fish request shape",
          h is not None and h.get("authorization") == "Bearer stub-key-123"
          and h.get("model") == "s3-pro"
          and json.loads(b.decode())["format"] == "pcm",
          str(h))
    h, b = find("/v1/speech/generate")
    check("Murf request shape",
          h is not None and h.get("api-key") == "stub-key-123"
          and json.loads(b.decode())["format"] == "PCM",
          str(h))
    h, b = find("/v1/audio/speech")
    check("Speechify request shape",
          h is not None and h.get("authorization") == "Bearer stub-key-123"
          and json.loads(b.decode())["output_format"] == "pcm_24000",
          str(h))
    h, b = find("/cognitiveservices/v1")
    check("Azure request shape",
          h is not None and h.get("ocp-apim-subscription-key") == "stub-key-123"
          and h.get("x-microsoft-outputformat") == "raw-24khz-16bit-mono-pcm"
          and b.decode().startswith("<speak"),
          str(h)[:200])

    # Live voice lists via the stub.
    for provider, expect in [
        ("elevenlabs", "StubGeorge"), ("fish", "Stub Rafi"),
        ("murf", "Stub Debarati"), ("speechify", "Stub Ritwik"),
        ("azure", "Stub Nabanita"),
    ]:
        proc = run_cli(["--provider", provider, "--list-voices",
                        "--api-key", "stub-key-123", "--base-url", base]
                       + (["--region", "eastus"] if provider == "azure" else []))
        check(f"CLI {provider} --list-voices (live)",
              proc.returncode == 0 and expect in proc.stdout,
              proc.stdout + proc.stderr)

    # Settings round-trip.
    proc = run_cli(["--set-voice-setting", "elevenlabs", "George", "stability=0.7",
                    "--voice-settings", os.path.join(OUTDIR, "vs.json")])
    check("CLI --set-voice-setting", proc.returncode == 0, proc.stdout + proc.stderr)
    proc = run_cli(["--show-voice", "George", "--provider", "elevenlabs",
                    "--voice-settings", os.path.join(OUTDIR, "vs.json")])
    check("CLI --show-voice after set", "0.7" in proc.stdout, proc.stdout)

    server.shutdown()
    print()
    if failures:
        print(f"{len(failures)} FAILURES: {failures}")
        return 1
    print("ALL STUB TESTS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
