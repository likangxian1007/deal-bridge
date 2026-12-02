#!/usr/bin/env python3
"""DealBridge 本地服务器：提供静态页面，并把 /api/chat、/api/transcribe 转发给大模型服务商。

只用 Python 标准库，无需安装依赖：
    python3 server.py                # 默认 http://localhost:8080
    PORT=9000 python3 server.py

密钥可以放在环境变量里（推荐，部署到服务器时密钥不会出现在浏览器）：
    DB_API_KEY=sk-xxx DB_API_BASE=https://api.deepseek.com python3 server.py
    DB_ASR_KEY=sk-yyy DB_ASR_BASE=https://api.siliconflow.cn/v1      （语音转写，可选）
若环境变量未设置，则使用网页“设置”里填写的 Key（通过请求头传来）。
DB_ALLOW_CLIENT_KEY=0 可禁止使用浏览器传来的 Key（公开部署时建议同时设置 DB_ACCESS_CODE）。
"""
import http.server
import json
import os
import socketserver
import urllib.error
import urllib.request
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT", "8080"))
API_KEY = os.environ.get("DB_API_KEY", "")
API_BASE = os.environ.get("DB_API_BASE", "")
ASR_KEY = os.environ.get("DB_ASR_KEY", "")
ASR_BASE = os.environ.get("DB_ASR_BASE", "")
ALLOW_CLIENT_KEY = os.environ.get("DB_ALLOW_CLIENT_KEY", "1") != "0"
ACCESS_CODE = os.environ.get("DB_ACCESS_CODE", "")  # 公开部署时的简单访问口令
MAX_BODY = 25 * 1024 * 1024


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _forward(self, path_suffix, env_base, env_key):
        if ACCESS_CODE and self.headers.get("X-Access-Code") != ACCESS_CODE:
            return self._json(401, {"error": "访问口令错误"})
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            return self._json(413, {"error": "请求过大"})
        body = self.rfile.read(length)
        base = env_base or self.headers.get("X-Target-Base", "")
        key = env_key or (self.headers.get("X-Api-Key", "") if ALLOW_CLIENT_KEY else "")
        if not (base.startswith("https://") or base.startswith("http://127.0.0.1")):
            return self._json(400, {"error": "接口地址必须以 https:// 开头"})
        if not key:
            return self._json(400, {"error": "没有可用的 API Key：请设置环境变量 DB_API_KEY，或在网页设置中填写"})
        url = base.rstrip("/") + path_suffix
        req = urllib.request.Request(url, data=body, method="POST", headers={
            "Content-Type": self.headers.get("Content-Type", "application/json"),
            "Authorization": "Bearer " + key,
        })
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
                self.send_response(r.status)
                self.send_header("Content-Type", r.headers.get("Content-Type", "application/json"))
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as e:
            data = e.read()
            self.send_response(e.code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:  # 网络错误等
            self._json(502, {"error": f"转发失败：{e}"})

    def do_GET(self):
        if urlparse(self.path).path == "/api/health":
            return self._json(200, {"ok": True, "serverKey": bool(API_KEY), "asrKey": bool(ASR_KEY or API_KEY),
                                    "needCode": bool(ACCESS_CODE), "version": "0.3", "model": os.environ.get("DB_MODEL", "deepseek-chat")})
        return super().do_GET()

    def do_POST(self):
        p = urlparse(self.path).path
        if p == "/api/chat":
            return self._forward("/chat/completions", API_BASE, API_KEY)
        if p == "/api/transcribe":
            return self._forward("/audio/transcriptions", ASR_BASE, ASR_KEY or API_KEY)
        self._json(404, {"error": "not found"})

    def log_message(self, fmt, *args):
        # 不记录请求体，避免把对话内容写进服务器日志
        if "/api/" in (args[0] if args else ""):
            super().log_message(fmt, *args)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    print(f"DealBridge 运行在 http://localhost:{PORT}  （Ctrl+C 退出）")
    print("环境变量密钥：" + ("已设置" if API_KEY else "未设置，将使用网页设置中的 Key"))
    Server(("0.0.0.0", PORT), Handler).serve_forever()
