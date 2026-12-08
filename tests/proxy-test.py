#!/usr/bin/env python3
"""Proxy test for Naz Voice Studio's server.py.

Starts the stub provider server (from tests/stub-test.py) and a copy of
server.py in /tmp with a stub providers.json whose Fish/Azure base URLs
point at the stub. Then verifies:
  * GET /api/ping -> ok + provider list
  * static file serving (GET / returns index.html)
  * POST /api/proxy forwards Fish + Azure calls with the right auth
    headers and returns the upstream PCM bytes
  * unknown provider -> 400, missing key -> 400
  * legacy POST /api/interactions still proxies Gemini

Usage: python3 tests/proxy-test.py
Exit 0 = all checks pass.
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TESTDIR = "/tmp/naz-voice-studio-proxy-test"
OUTDIR = "/tmp/naz-voice-studio-test"

# Import the Stub handler from stub-test.py without running its main().
spec = importlib.util.spec_from_file_location("stub_test", os.path.join(HERE, "stub-test.py"))
stub_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stub_mod)


def http(method, url, headers=None, body=None):
    data = None
    if body is not None:
        data = body.encode("utf-8") if isinstance(body, str) else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, resp.headers.get("Content-Type", ""), resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.headers.get("Content-Type", ""), exc.read()


def main():
    failures = []

    def check(name, cond, detail=""):
        print(("PASS " if cond else "FAIL ") + name + (f" — {detail}" if detail and not cond else ""))
        if not cond:
            failures.append(name)

    # 1) Stub provider server.
    stub_server = stub_mod.http.server.ThreadingHTTPServer(("127.0.0.1", 0), stub_mod.Stub)
    stub_port = stub_server.server_address[1]
    import threading
    threading.Thread(target=stub_server.serve_forever, daemon=True).start()
    stub_base = f"http://127.0.0.1:{stub_port}"

    # 2) Temp server dir: copy server.py + static files, stub providers.json.
    if os.path.exists(TESTDIR):
        shutil.rmtree(TESTDIR)
    os.makedirs(TESTDIR)
    for name in ("server.py", "index.html", "app.js", "providers-data.js", "styles.css"):
        shutil.copy(os.path.join(ROOT, name), os.path.join(TESTDIR, name))
    providers = json.load(open(os.path.join(ROOT, "providers.json")))
    for p in providers["providers"]:
        if p["id"] in ("fish", "azure", "gemini"):
            p["baseUrl"] = stub_base if p["id"] != "azure" else stub_base
    json.dump(providers, open(os.path.join(TESTDIR, "providers.json"), "w"),
              ensure_ascii=False, indent=2)

    proxy_port = 18099
    proc = subprocess.Popen(
        [sys.executable, "server.py", "--port", str(proxy_port)],
        cwd=TESTDIR, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        # Wait for the server to answer /api/ping.
        ping_ok = False
        for _ in range(30):
            try:
                status, _, body = http("GET", f"http://127.0.0.1:{proxy_port}/api/ping")
                if status == 200:
                    ping_ok = True
                    break
            except Exception:
                pass
            time.sleep(0.2)
        check("proxy /api/ping", ping_ok)
        if ping_ok:
            data = json.loads(body.decode())
            check("proxy /api/ping lists providers",
                  data.get("ok") is True and "fish" in data.get("providers", []),
                  str(data))

        status, _, body = http("GET", f"http://127.0.0.1:{proxy_port}/")
        check("proxy serves index.html",
              status == 200 and b"Naz Voice Studio" in body, f"status {status}")

        # Fish via proxy: key becomes Authorization Bearer, model header forwarded.
        stub_mod.REQUESTS.clear()
        status, ctype, body = http("POST", f"http://127.0.0.1:{proxy_port}/api/proxy",
                                   {"Content-Type": "application/json", "X-Api-Key": "stub-key-123"},
                                   {"provider": "fish", "method": "POST", "path": "/v1/tts",
                                    "headers": {"model": "s3-pro"},
                                    "body": {"text": "hello", "reference_id": "stub-fish-1",
                                             "format": "pcm", "sample_rate": 44100}})
        check("proxy Fish /v1/tts returns PCM",
              status == 200 and len(body) == 44100, f"status {status}, {len(body)} bytes")
        rec = [r for r in stub_mod.REQUESTS if r[0].startswith("/v1/tts")]
        check("proxy Fish auth + model header",
              bool(rec) and rec[0][1].get("authorization") == "Bearer stub-key-123"
              and rec[0][1].get("model") == "s3-pro", str(rec[0][1]) if rec else "no request seen")

        # Azure via proxy: key becomes Ocp-Apim-Subscription-Key, region in base URL.
        stub_mod.REQUESTS.clear()
        status, ctype, body = http("POST", f"http://127.0.0.1:{proxy_port}/api/proxy",
                                   {"Content-Type": "application/json", "X-Api-Key": "stub-key-123",
                                    "X-Api-Region": "eastus"},
                                   {"provider": "azure", "method": "POST",
                                    "path": "/cognitiveservices/v1",
                                    "headers": {"Content-Type": "application/ssml+xml",
                                                "X-Microsoft-OutputFormat": "raw-24khz-16bit-mono-pcm"},
                                    "body": "<speak version=\"1.0\"><voice name=\"x\">hi</voice></speak>"})
        check("proxy Azure /cognitiveservices/v1 returns PCM",
              status == 200 and len(body) == 24000, f"status {status}, {len(body)} bytes")
        rec = [r for r in stub_mod.REQUESTS if r[0].startswith("/cognitiveservices/v1")]
        check("proxy Azure auth header",
              bool(rec) and rec[0][1].get("ocp-apim-subscription-key") == "stub-key-123",
              str(rec[0][1]) if rec else "no request seen")

        # Legacy Gemini alias still works.
        status, ctype, body = http("POST", f"http://127.0.0.1:{proxy_port}/api/interactions",
                                   {"Content-Type": "application/json", "X-Api-Key": "stub-key-123"},
                                   {"model": "gemini-3.8-flash-tts", "input": []})
        check("proxy legacy /api/interactions",
              status == 200 and b"model_output" in body, f"status {status}")

        # Error paths.
        status, _, _ = http("POST", f"http://127.0.0.1:{proxy_port}/api/proxy",
                            {"Content-Type": "application/json", "X-Api-Key": "k"},
                            {"provider": "nope", "method": "GET", "path": "/"})
        check("proxy unknown provider -> 400", status == 400, f"status {status}")
        status, _, _ = http("POST", f"http://127.0.0.1:{proxy_port}/api/proxy",
                            {"Content-Type": "application/json"},
                            {"provider": "fish", "method": "GET", "path": "/model"})
        check("proxy missing key -> 400", status == 400, f"status {status}")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        stub_server.shutdown()

    print()
    if failures:
        print(f"{len(failures)} FAILURES: {failures}")
        return 1
    print("ALL PROXY TESTS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
