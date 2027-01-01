# -*- coding: utf-8 -*-
"""
오사카 여행 웹앱 로컬 HTTP 서버 (IPv4 127.0.0.1 고정 바인딩)
- 정적 파일(index.html, css/, js/, data/) 서빙
- Cloudflare Worker와 동일한 /api/config 및 /api/db(GAS Google Sheets API 프록시) 제공
- 비밀키는 gitignored .env.local 파일에서만 읽음
"""
import http.server
import json
import os
import socketserver
import sys
import urllib.parse
import urllib.request
from pathlib import Path

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8780
ROOT_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT_DIR / ".env.local"


def load_local_env():
    env = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    for k in ("GOOGLE_MAPS_API_KEY", "GAS_WEBAPP_URL", "GAS_API_KEY", "GOOGLE_SHEET_URL"):
        if os.environ.get(k):
            env[k] = os.environ[k]
    return env


class OsakaAppRequestHandler(http.server.SimpleHTTPRequestHandler):
    """정적 자산 + /api/config + /api/db(GAS 프록시) 핸들러"""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/config":
            env = load_local_env()
            self.send_json(200, {
                "googleMapsApiKey": env.get("GOOGLE_MAPS_API_KEY", ""),
                "gasConnected": bool(env.get("GAS_WEBAPP_URL") and env.get("GAS_API_KEY")),
                "sheetUrl": env.get("GOOGLE_SHEET_URL", "https://docs.google.com/spreadsheets/d/1s_TxFMoFjjE2L6gyumFWs58Z3u_CtYG6e2t9ISaSKUc/edit"),
                "env": "local"
            })
            return

        if parsed.path == "/api/db":
            env = load_local_env()
            gas_url = env.get("GAS_WEBAPP_URL", "")
            gas_key = env.get("GAS_API_KEY", "")
            if not gas_url or not gas_key:
                self.send_json(200, {"ok": False, "reason": "GAS_NOT_CONFIGURED"})
                return
            try:
                sep = "&" if "?" in gas_url else "?"
                target = f"{gas_url}{sep}action=getAll&key={urllib.parse.quote(gas_key)}"
                req = urllib.request.Request(target, headers={"User-Agent": "OsakaTravelApp/1.0"})
                with urllib.request.urlopen(req, timeout=20) as resp:
                    raw = resp.read().decode("utf-8")
                data = json.loads(raw)
                self.send_json(200, data)
            except Exception as exc:
                self.send_json(502, {"ok": False, "error": str(exc)})
            return

        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        super().end_headers()


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    os.chdir(ROOT_DIR)
    with ReusableTCPServer(("127.0.0.1", PORT), OsakaAppRequestHandler) as httpd:
        print(f"Serving {ROOT_DIR} at http://127.0.0.1:{PORT}", flush=True)
        httpd.serve_forever()
