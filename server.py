#!/usr/bin/env python3
"""Naz Voice Studio — tiny local server (OPTIONAL for most providers).

The web UI (index.html) normally works standalone: just open the file and
it calls the provider's API directly from your browser. Two providers
cannot be called from a browser and need this server instead:

  * Fish Audio — browser CORS not verified, so it always goes via the proxy.
  * Microsoft Azure Speech — REST synthesis from a browser is not
    documented (Microsoft's browser path is the Speech SDK), so it always
    goes via the proxy.

What it does:
  * Serves index.html, app.js, providers-data.js and styles.css at
    http://localhost:8000/
  * GET /api/ping — health check the UI uses to show whether the server
    is running.
  * POST /api/proxy — generic provider proxy. The UI sends
    {"provider": "<id>", "method": "GET"|"POST", "path": "/v1/...",
     "headers": {...}, "body": "<json or text>"} plus the key in the
    X-Api-Key header (and X-Api-Region for Azure). The server looks the
    provider up in providers.json, applies that provider's auth scheme,
    forwards the request, and returns the upstream status + body.
    Only a small allow-list of headers is forwarded (Content-Type,
    X-Microsoft-OutputFormat, model, Accept).
  * POST /api/interactions — legacy Gemini alias, kept for older UIs.

Usage:
  python3 server.py            # then open http://localhost:8000/
  python3 server.py --port 8080

The API key is read from the X-Api-Key header, forwarded to the provider,
and never written to disk or logged.
"""

import argparse
import json
import urllib.error
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROVIDERS_FILE = HERE / "providers.json"

GEMINI_UPSTREAM = "https://generativelanguage.googleapis.com/v1beta/interactions"

# Headers the UI is allowed to ask the proxy to forward.
FORWARD_HEADERS = {"content-type", "x-microsoft-outputformat", "model", "accept"}


def load_providers():
    try:
        data = json.loads(PROVIDERS_FILE.read_text())
        return {p["id"]: p for p in data.get("providers", [])}
    except (OSError, ValueError):
        return {}


PROVIDERS = load_providers()


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        # Keep the log quiet, and never log headers (they carry the key).
        pass

    def do_GET(self):
        if self.path == "/api/ping":
            body = json.dumps(
                {"ok": True, "providers": sorted(PROVIDERS)}
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_POST(self):
        if self.path == "/api/interactions":
            self._handle_gemini_legacy()
            return
        if self.path == "/api/proxy":
            self._handle_proxy()
            return
        self.send_error(404, "not found")

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length else b""
        try:
            return json.loads(raw.decode("utf-8")) if raw else None
        except (ValueError, UnicodeDecodeError):
            return None

    def _reply(self, status, data, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _handle_gemini_legacy(self):
        api_key = self.headers.get("X-Api-Key", "")
        if not api_key:
            self.send_error(400, "missing X-Api-Key header")
            return
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length)
        try:
            json.loads(body.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self.send_error(400, "body must be JSON")
            return
        url = (PROVIDERS.get("gemini", {}).get("baseUrl") or GEMINI_UPSTREAM) \
            + "/v1beta/interactions?key=" + urllib.request.quote(api_key)
        req = urllib.request.Request(
            url, data=body,
            headers={"Content-Type": "application/json"}, method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                data = resp.read()
                status = resp.status
                ctype = resp.headers.get("Content-Type", "application/json")
        except urllib.error.HTTPError as exc:
            data = exc.read()
            status = exc.code
            ctype = exc.headers.get("Content-Type", "application/json")
        self._reply(status, data, ctype)

    def _handle_proxy(self):
        payload = self._read_json_body()
        if not isinstance(payload, dict):
            self.send_error(400, "body must be JSON")
            return
        provider_id = payload.get("provider", "")
        provider = PROVIDERS.get(provider_id)
        if not provider:
            self.send_error(400, "unknown provider: " + str(provider_id))
            return
        api_key = self.headers.get("X-Api-Key", "")
        if not api_key:
            self.send_error(400, "missing X-Api-Key header")
            return
        region = self.headers.get("X-Api-Region", "")
        base = (provider.get("baseUrl") or "").replace("{region}", region)
        if not base:
            self.send_error(400, "provider has no base URL")
            return
        path = payload.get("path") or ""
        if not path.startswith("/"):
            self.send_error(400, "path must start with /")
            return
        method = (payload.get("method") or "GET").upper()
        if method not in ("GET", "POST"):
            self.send_error(400, "only GET and POST are proxied")
            return
        url = base + path
        headers = {}
        for name, value in (payload.get("headers") or {}).items():
            if str(name).lower() in FORWARD_HEADERS and value is not None:
                headers[name] = str(value)
        # Apply the provider's auth scheme.
        auth = provider.get("auth") or {}
        if auth.get("type") == "query":
            sep = "&" if "?" in url else "?"
            url += sep + urllib.request.quote(auth.get("param", "key")) + "=" + urllib.request.quote(api_key)
        elif auth.get("type") == "header":
            headers[auth["header"]] = (auth.get("prefix") or "") + api_key
        body = payload.get("body")
        data = None
        if body is not None:
            data = body.encode("utf-8") if isinstance(body, str) else json.dumps(body).encode("utf-8")
            if "Content-Type" not in headers and "content-type" not in {k.lower() for k in headers}:
                headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                out = resp.read()
                status = resp.status
                ctype = resp.headers.get("Content-Type", "application/octet-stream")
        except urllib.error.HTTPError as exc:
            out = exc.read()
            status = exc.code
            ctype = exc.headers.get("Content-Type", "application/json")
        except urllib.error.URLError as exc:
            self.send_error(502, "upstream unreachable: " + str(exc.reason))
            return
        self._reply(status, out, ctype)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()
    server = ThreadingHTTPServer(
        (args.host, args.port), partial(Handler, directory=".")
    )
    print(f"Naz Voice Studio at http://{args.host}:{args.port}/")
    print("Open that page, pick a provider, paste your key, and generate.")
    print("Providers served by the proxy:", ", ".join(sorted(PROVIDERS)) or "(none — providers.json missing)")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
