#!/usr/bin/env python3
"""Hydrogen · 本地学习台

A dependency-free local web server for the Hydrogen study desk.

  * Serves the static app from this folder.
  * Proxies OpenAI-compatible chat requests to the provider the user configured,
    so browsers never have to fight CORS and the API key never leaves the machine
    except on the direct HTTPS call to the chosen provider.

Run:
    python3 server.py --open

Everything is bound to 127.0.0.1. No telemetry, no remote assets, no database
outside the browser's local IndexedDB.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import socket
import ssl
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIG_FILE = ROOT / "config.local.json"
CONFIG_LOCK = threading.Lock()
VERSION = "1.0.0"
DEFAULT_PORT = 4173
MAX_BODY = 32 * 1024 * 1024  # generous enough for a compressed phone photo
CHAT_TIMEOUT = 180

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/manifest+json", ".webmanifest")


def chat_completions_url(base_url: str) -> str:
    """Accept a base URL or a full endpoint and return a /chat/completions URL."""
    base = (base_url or "").strip().rstrip("/")
    if not base:
        raise ValueError("请先在设置中填写 API 地址")
    parsed = urllib.parse.urlparse(base)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("API 地址需要是完整的 http(s) 地址")
    if base.endswith("/chat/completions"):
        return base
    return base + "/chat/completions"


def upstream_error(payload: bytes, status: int) -> str:
    """Pull the most useful message out of an OpenAI-style error body."""
    text = payload.decode("utf-8", "replace").strip()
    try:
        data = json.loads(text)
    except Exception:
        return text[:800] or f"上游返回 HTTP {status}"
    if isinstance(data, dict):
        err = data.get("error")
        if isinstance(err, dict):
            msg = err.get("message") or err.get("msg") or err.get("detail")
            if msg:
                return str(msg)
        if isinstance(err, str) and err:
            return err
        for key in ("message", "msg", "detail"):
            if data.get(key):
                return str(data[key])
    return text[:800]


SEARCH_URL = "https://open.bigmodel.cn/api/paas/v4/web_search"


def message_text(message) -> str:
    content = (message or {}).get("content") if isinstance(message, dict) else ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for part in content:
            if isinstance(part, str):
                parts.append(part)
            elif isinstance(part, dict) and part.get("type") == "text":
                parts.append(str(part.get("text") or ""))
        return "\n".join(parts)
    return ""


def zhipu_search(api_key: str, query: str, count: int = 5) -> list:
    """Use the user's existing Zhipu key to fetch web results, not a second key."""
    query = (query or "").strip()
    if not query:
        return []
    payload = {
        "search_query": query[:200],
        "search_engine": "search_std",
        "search_intent": False,
        "count": max(1, min(int(count), 8)),
        "content_size": "medium",
    }
    req = urllib.request.Request(
        SEARCH_URL,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": "Bearer " + api_key,
            "User-Agent": "HydrogenLocal/" + VERSION,
        },
    )
    context = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=20, context=context) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    results = []
    for item in (data.get("search_result") or [])[:8]:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        link = str(item.get("link") or "").strip()
        content = str(item.get("content") or "").strip()
        if not (title and link and content):
            continue
        results.append({
            "title": title[:180],
            "url": link,
            "snippet": content[:900],
            "date": str(item.get("publish_date") or "").strip(),
        })
    return results


def search_context(results: list) -> str:
    lines = [
        "下面是刚刚联网检索到的网页摘要。它们可能过时、重复或不准确。",
        "回答事实性问题时优先据此；不要写 [1] 这样的编号，也不要在正文里列来源清单或 URL，来源会由应用展示。",
        "如果这些摘要不足以回答，明确说明，不要编造来源。",
        "",
    ]
    for i, item in enumerate(results, 1):
        lines.append(f"来源 {i}：{item['title']}")
        lines.append(f"URL: {item['url']}")
        if item.get("date"):
            lines.append(f"日期: {item['date']}")
        lines.append(item["snippet"])
        lines.append("")
    return "\n".join(lines)


def attach_search_context(messages: list, results: list) -> list:
    context = search_context(results)
    next_messages = [dict(m) for m in messages]
    if next_messages and next_messages[0].get("role") == "system":
        next_messages[0]["content"] = str(next_messages[0].get("content") or "") + "\n\n" + context
    else:
        next_messages.insert(0, {"role": "system", "content": context})
    return next_messages


class HydrogenHandler(BaseHTTPRequestHandler):
    server_version = "HydrogenLocal/" + VERSION
    protocol_version = "HTTP/1.1"

    # ---------------------------------------------------------------- helpers

    def log_message(self, fmt: str, *args) -> None:  # keep terminal calm
        message = fmt % args
        if "/api/" in message or " 500 " in message or " 404 " in message:
            sys.stderr.write("  %s  %s\n" % (time.strftime("%H:%M:%S"), message))

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, status: int, body: bytes, content_type: str, cache: str = "no-cache") -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0:
            raise ValueError("请求内容为空")
        if length > MAX_BODY:
            raise ValueError("图片或请求太大，请压缩后再试")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            raise ValueError("请求不是合法 JSON") from exc
        if not isinstance(data, dict):
            raise ValueError("请求格式不正确")
        return data

    # ------------------------------------------------------------------ routes

    def do_OPTIONS(self) -> None:  # local same-origin app, but be kind
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path == "/api/health":
            self.send_json(200, {"ok": True, "app": "hydrogen", "version": VERSION})
            return
        if path == "/api/config":
            config = read_config()
            self.send_json(200, {"ok": True, **config})
            return
        if path.startswith("/api/"):
            self.send_json(404, {"ok": False, "error": "未知接口"})
            return
        self.serve_static(path)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path not in ("/api/chat", "/api/config"):
            self.send_json(404, {"ok": False, "error": "未知接口"})
            return
        try:
            body = self.read_json_body()
        except ValueError as exc:
            self.send_json(400, {"ok": False, "error": str(exc)})
            return
        if parsed.path == "/api/config":
            try:
                config = update_config(body)
            except ValueError as exc:
                self.send_json(400, {"ok": False, "error": str(exc)})
                return
            except OSError as exc:
                self.send_json(500, {"ok": False, "error": "配置文件写入失败：%s" % exc})
                return
            self.send_json(200, {"ok": True, **config})
            return
        self.proxy_chat(body)

    # ------------------------------------------------------------------ static

    def serve_static(self, url_path: str) -> None:
        rel = urllib.parse.unquote(url_path or "/")
        if rel.endswith("/"):
            rel += "index.html"
        target = (ROOT / rel.lstrip("/")).resolve()
        try:
            target.relative_to(ROOT)
        except ValueError:
            self.send_json(403, {"ok": False, "error": "禁止访问"})
            return
        if target.name in ("config.local.json", "config.local.json.tmp"):
            self.send_json(403, {"ok": False, "error": "配置文件不通过网页提供"})
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            # SPA-ish fallback for in-app deep links, but never for missing assets.
            if "." not in Path(rel).name:
                target = ROOT / "index.html"
            else:
                self.send_bytes(404, b"Not found", "text/plain; charset=utf-8")
                return
        try:
            body = target.read_bytes()
        except OSError:
            self.send_bytes(500, b"Read error", "text/plain; charset=utf-8")
            return
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json", "image/svg+xml"):
            ctype += "; charset=utf-8"
        cache = "no-cache" if target.suffix in (".html", ".js", ".css") else "public, max-age=3600"
        self.send_bytes(200, body, ctype, cache)

    # -------------------------------------------------------------------- chat

    def proxy_chat(self, body: dict) -> None:
        base_url = body.get("baseUrl") or ""
        api_key = (body.get("apiKey") or "").strip()
        model = (body.get("model") or "").strip()
        provider = str(body.get("provider") or "").strip()
        stored = read_config()["providers"].get(provider) if provider else None
        if stored:
            api_key = api_key or (stored.get("apiKey") or "").strip()
            base_url = base_url or (stored.get("baseUrl") or "").strip()
            model = model or (stored.get("model") or "").strip()
        if api_key.lower().startswith("bearer "):
            api_key = api_key[7:].strip()
        messages = body.get("messages")
        if not api_key:
            self.send_json(400, {"ok": False, "error": "还没有填写 API 密钥，请到「设置」里接入。"})
            return
        if not model:
            self.send_json(400, {"ok": False, "error": "还没有选择模型，请到「设置」里填写模型名。"})
            return
        if not isinstance(messages, list) or not messages:
            self.send_json(400, {"ok": False, "error": "消息内容为空。"})
            return
        try:
            url = chat_completions_url(base_url)
        except ValueError as exc:
            self.send_json(400, {"ok": False, "error": str(exc)})
            return

        payload = {
            "model": model,
            "messages": messages,
            "temperature": body.get("temperature", 0.3),
            "stream": False,
        }
        if body.get("maxTokens"):
            try:
                payload["max_tokens"] = max(1, int(body["maxTokens"]))
            except (TypeError, ValueError):
                pass
        if body.get("responseFormat") == "json":
            payload["response_format"] = {"type": "json_object"}
        # GLM-5.3 / GLM-5.3-FLASH always think and default to reasoning_effort=max;
        # for a plain chat answer use the mildest effort so the whole token budget
        # is not consumed by hidden reasoning.
        provider_name = str(body.get("provider") or "").strip().lower()
        model_name = str(model or "").strip().lower()
        # Treat a custom endpoint pointed at BigModel as Zhipu too.
        is_zhipu = provider_name == "zhipu" or "bigmodel.cn" in urllib.parse.urlparse(url).netloc
        if is_zhipu and model_name.startswith(("glm-5.3", "glm-5.2")):
            payload.setdefault("reasoning_effort", "low")

        # Optional web search. Uses the same Zhipu key, so no second service
        # or extra key is needed. Search failures never block the answer.
        search_meta = None
        if body.get("webSearch") is True and not body.get("responseFormat"):
            if not is_zhipu:
                search_meta = {"used": False, "reason": "unsupported"}
            else:
                query = ""
                for item in reversed(messages):
                    if isinstance(item, dict) and item.get("role") == "user":
                        query = message_text(item).strip()
                        break
                if len(query) >= 2:
                    try:
                        results = zhipu_search(api_key, query)
                        if results:
                            payload["messages"] = attach_search_context(messages, results)
                            search_meta = {
                                "used": True,
                                "query": query[:200],
                                "sources": [
                                    {"title": r["title"], "url": r["url"], "date": r.get("date", "")}
                                    for r in results
                                ],
                            }
                            sys.stderr.write("  %s  ⌕ web search  %d results\n" % (time.strftime("%H:%M:%S"), len(results)))
                        else:
                            search_meta = {"used": False, "reason": "empty", "query": query[:200]}
                    except Exception as exc:  # noqa: BLE001 - search is best effort
                        search_meta = {"used": False, "reason": "error", "detail": str(exc)[:200]}
                        sys.stderr.write("  %s  ! web search failed: %s\n" % (time.strftime("%H:%M:%S"), str(exc)[:160]))
                else:
                    search_meta = {"used": False, "reason": "short"}

        host = urllib.parse.urlparse(url).netloc
        sys.stderr.write("  %s  → %s  [%s]\n" % (time.strftime("%H:%M:%S"), host, model))
        started = time.time()
        attempts = 0
        data = None
        while True:
            req = urllib.request.Request(
                url,
                data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                method="POST",
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "Authorization": "Bearer " + api_key,
                    "User-Agent": "HydrogenLocal/" + VERSION,
                },
            )
            try:
                context = ssl.create_default_context()
                with urllib.request.urlopen(req, timeout=CHAT_TIMEOUT, context=context) as resp:
                    raw = resp.read()
                try:
                    data = json.loads(raw.decode("utf-8"))
                except Exception:
                    self.send_json(502, {"ok": False, "error": "上游返回了无法解析的内容。", "detail": raw[:500].decode("utf-8", "replace")})
                    return
                break
            except urllib.error.HTTPError as exc:
                detail = upstream_error(exc.read(), exc.code)
                # Some newer reasoning models reject max_tokens or temperature.
                # Retry once with the compatible field names instead of failing.
                if attempts < 2 and exc.code in (400, 422) and adapt_chat_payload(payload, detail):
                    attempts += 1
                    sys.stderr.write("  %s  ↻ %s  retry with compatible fields\n" % (time.strftime("%H:%M:%S"), host))
                    continue
                self.send_json(502, {"ok": False, "status": exc.code, "error": friendly_http_error(exc.code, detail), "detail": detail})
                return
            except urllib.error.URLError as exc:
                reason = getattr(exc, "reason", exc)
                self.send_json(502, {"ok": False, "error": "连接不上 API 地址，请检查网络或接口地址。", "detail": str(reason)})
                return
            except (TimeoutError, socket.timeout):
                self.send_json(504, {"ok": False, "error": "请求超时了。图片较大或模型响应较慢，可以稍后重试。"})
                return
            except Exception as exc:  # noqa: BLE001 - surface a useful local message
                self.send_json(500, {"ok": False, "error": "本地代理出错。", "detail": str(exc)})
                return

        data = normalize_chat_response(data)
        sys.stderr.write("  %s  ← %s  %.1fs\n" % (time.strftime("%H:%M:%S"), host, time.time() - started))
        result = {"ok": True, "data": data}
        if search_meta is not None:
            result["webSearch"] = search_meta
        self.send_json(200, result)


def adapt_chat_payload(payload: dict, detail: str) -> bool:
    """Adapt a request for providers that renamed or reject optional fields."""
    low = (detail or "").lower()
    changed = False
    if "max_tokens" in low and any(word in low for word in ("max_completion_tokens", "unsupported", "not supported", "unknown parameter")):
        if "max_tokens" in payload and "max_completion_tokens" not in payload:
            payload["max_completion_tokens"] = payload.pop("max_tokens")
            changed = True
    if "temperature" in low and any(word in low for word in ("unsupported", "not supported", "does not support")):
        if "temperature" in payload:
            payload.pop("temperature", None)
            changed = True
    if "response_format" in low and any(word in low for word in ("unsupported", "not supported", "does not support")):
        if "response_format" in payload:
            payload.pop("response_format", None)
            changed = True
    return changed


CITATION_RE = re.compile(r"\[\s*\]|\[\s*[1-9]\d{0,2}\s*\](?!\()")


def strip_citation_marks(text):
    """Remove inline [1]/[] markers while keeping Markdown links and math intervals."""
    if not isinstance(text, str):
        return text
    out = CITATION_RE.sub("", text)
    out = re.sub(r"[ \t]+([，。；：！？,\.!?;:])", r"\1", out)
    out = re.sub(r"[ \t]{2,}", " ", out)
    return out.strip()


def normalize_chat_response(data):
    """Expose choices[0].text as content; keep reasoning separate."""
    if not isinstance(data, dict):
        return data
    choices = data.get("choices")
    if isinstance(choices, list) and choices:
        choice = choices[0]
        if not isinstance(choice, dict):
            return data
        message = choice.get("message")
        if not isinstance(message, dict):
            message = {}
            choice["message"] = message
        if not message.get("content"):
            # Older compatible servers put plain text under choice.text.
            # Do not turn reasoning_content into the final answer.
            if choice.get("text"):
                message["content"] = choice["text"]
        for key in ("content", "reasoning_content", "reasoning"):
            if isinstance(message.get(key), str):
                message[key] = strip_citation_marks(message[key])
    return data


def friendly_http_error(status: int, detail: str) -> str:
    detail = (detail or "").strip()
    low = detail.lower()
    if status == 401:
        return "API 密钥无效或已过期，请到「设置」里重新填写。"
    if status == 403:
        return "这个密钥没有调用该模型的权限。"
    if status == 404:
        return "接口地址或模型名不正确，请检查「设置」。"
    if status == 429:
        return "请求太频繁或额度不足，稍后再试。"
    if "image" in low or "vision" in low or "multimodal" in low:
        return "当前模型不支持图片输入，请换一个视觉模型（例如 qwen-vl-max、glm-4v-plus、gpt-4o-mini）。"
    if status >= 500:
        return "模型服务暂时不可用，请稍后重试。"
    return detail[:400] or f"请求失败（HTTP {status}）"


def read_config() -> dict:
    """Read the local provider config, returning an empty shape when absent."""
    empty = {"active": "openai", "providers": {}}
    try:
        data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return empty
    except Exception as exc:
        sys.stderr.write("  config.local.json 读取失败：%s\n" % exc)
        return empty
    if not isinstance(data, dict):
        return empty
    active = data.get("active")
    providers = data.get("providers")
    if not isinstance(active, str) or not active:
        active = "openai"
    if not isinstance(providers, dict):
        providers = {}
    cleaned = {}
    for pid, entry in providers.items():
        if isinstance(pid, str) and pid and isinstance(entry, dict):
            cleaned[pid] = {k: v for k, v in entry.items() if k in ("baseUrl", "apiKey", "model", "visionModel") and isinstance(v, str)}
    return {"active": active, "providers": cleaned}


def write_config(config: dict) -> None:
    """Atomically write the local provider config with owner-only permissions."""
    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    temp = CONFIG_FILE.with_name(CONFIG_FILE.name + ".tmp")
    temp.write_text(json.dumps(config, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.chmod(temp, 0o600)
    os.replace(temp, CONFIG_FILE)


def update_config(body: dict) -> dict:
    provider = str(body.get("provider") or "").strip()
    if not provider or len(provider) > 40:
        raise ValueError("服务商标识不正确")
    with CONFIG_LOCK:
        config = read_config()
        entry = config["providers"].get(provider, {})
        for field in ("baseUrl", "model", "visionModel"):
            value = body.get(field)
            if isinstance(value, str):
                entry[field] = value.strip()
        api_key = body.get("apiKey")
        if isinstance(api_key, str) and api_key.strip():
            entry["apiKey"] = api_key.strip()
        elif body.get("clearKey") is True:
            entry.pop("apiKey", None)
        config["providers"][provider] = entry
        config["active"] = provider
        write_config(config)
        return config


def bind_server(port: int) -> ThreadingHTTPServer:
    """Bind exactly one port.

    Silently moving to a different port would change the browser origin, which
    gives the app a different IndexedDB and makes saved API settings look lost.
    """
    httpd = ThreadingHTTPServer(("127.0.0.1", port), HydrogenHandler)
    httpd.daemon_threads = True
    return httpd


def running_hydrogen(port: int, timeout: float = 0.8) -> bool:
    """Return True when a Hydrogen server already answers on this port."""
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(
            "http://127.0.0.1:%d/api/health" % port, timeout=timeout
        ) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return isinstance(data, dict) and data.get("app") == "hydrogen"
    except Exception:
        return False


def print_banner(url: str) -> None:
    print()
    print("  ┌─────────────────────────────────────────────┐")
    print("  │  Hydrogen · 本地学习台                     │")
    print("  │  HYDROGEN / LOCAL STUDY DESK               │")
    print("  └─────────────────────────────────────────────┘")
    print()
    print("  打开： %s" % url)
    print("  数据： 只保存在这台电脑的浏览器里（IndexedDB）")
    print("  停止： 按 Ctrl+C")
    print()




def main() -> None:
    parser = argparse.ArgumentParser(description="Hydrogen · 本地学习台")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="固定端口（默认 4173）")
    parser.add_argument("--open", action="store_true", help="启动后自动打开浏览器")
    parser.add_argument("--no-browser", action="store_true", help="不自动打开浏览器")
    args = parser.parse_args()

    if not (1024 <= args.port <= 65535):
        raise SystemExit("端口需要在 1024–65535 之间。")

    url = "http://127.0.0.1:%d/" % args.port

    # One stable origin matters: IndexedDB (and therefore the saved API key)
    # is scoped to scheme + host + port. Reuse an already-running Hydrogen
    # instead of opening a second server on another port.
    if running_hydrogen(args.port):
        print()
        print("  Hydrogen 已经在运行：%s" % url)
        print("  不会重复启动，也不会改变浏览器数据所在的地址。")
        print()
        if args.open and not args.no_browser:
            webbrowser.open(url)
        return

    try:
        httpd = bind_server(args.port)
    except OSError as exc:
        print()
        print("  无法使用端口 %d：%s" % (args.port, exc))
        print()
        print("  为了不让 API 设置“消失”，Hydrogen 不会自动换端口。")
        print("  请关闭占用该端口的程序后重试，或用 --port 指定一个固定端口。")
        print()
        raise SystemExit(1)

    print_banner(url)
    if args.open and not args.no_browser:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n  已停止。数据仍然留在浏览器里。\n")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
