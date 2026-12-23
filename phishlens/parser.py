from __future__ import annotations
from email import policy
from email.parser import BytesParser
from email.utils import parseaddr
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
import re

MAX_MESSAGE_BYTES = 1_000_000

class _HTMLExtractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.text_parts: list[str] = []
        self.links: list[dict[str, str]] = []
        self._anchor_text: list[str] | None = None
        self._anchor_href = ""

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "a":
            self._anchor_text = []
            self._anchor_href = dict(attrs).get("href", "") or ""

    def handle_data(self, data):
        self.text_parts.append(data)
        if self._anchor_text is not None:
            self._anchor_text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._anchor_text is not None:
            self.links.append({
                "text": " ".join(" ".join(self._anchor_text).split()),
                "url": self._anchor_href
            })
            self._anchor_text = None
            self._anchor_href = ""

def _decode_part(part) -> str:
    try:
        content = part.get_content()
        if isinstance(content, str):
            return content
        if isinstance(content, bytes):
            return content.decode(part.get_content_charset() or "utf-8", errors="replace")
    except Exception:
        pass
    payload = part.get_payload(decode=True) or b""
    return payload.decode(part.get_content_charset() or "utf-8", errors="replace")

def _addresses(value: str) -> tuple[str, str]:
    name, address = parseaddr(value or "")
    return name, address.lower()

def parse_eml_bytes(raw: bytes) -> dict[str, Any]:
    if len(raw) > MAX_MESSAGE_BYTES:
        raise ValueError(f"Message exceeds {MAX_MESSAGE_BYTES} bytes")
    msg = BytesParser(policy=policy.default).parsebytes(raw)
    plain_parts, html_parts = [], []
    if msg.is_multipart():
        for part in msg.walk():
            if part.is_multipart() or part.get_content_disposition() == "attachment":
                continue
            ctype = part.get_content_type().lower()
            if ctype == "text/plain":
                plain_parts.append(_decode_part(part))
            elif ctype == "text/html":
                html_parts.append(_decode_part(part))
    else:
        ctype = msg.get_content_type().lower()
        body = _decode_part(msg)
        (html_parts if ctype == "text/html" else plain_parts).append(body)

    links: list[dict[str, str]] = []
    html_text = []
    for html in html_parts:
        extractor = _HTMLExtractor()
        try:
            extractor.feed(html)
            html_text.append(" ".join(extractor.text_parts))
            links.extend(extractor.links)
        except Exception:
            html_text.append(re.sub(r"<[^>]+>", " ", html))
    body_text = "\n".join(plain_parts + html_text).strip()
    # Also collect bare URLs from the text; never fetch or resolve them.
    for url in re.findall(r'(?i)\b(?:https?://|www\.)[^\s<>"\']+', body_text):
        clean = url.rstrip(".,);]")
        if clean and not any(x["url"] == clean for x in links):
            links.append({"text": clean, "url": clean})
    from_name, from_email = _addresses(str(msg.get("From", "")))
    _, reply_email = _addresses(str(msg.get("Reply-To", "")))
    _, return_email = _addresses(str(msg.get("Return-Path", "")))
    return {
        "subject": str(msg.get("Subject", "")),
        "from": str(msg.get("From", "")),
        "from_email": from_email,
        "reply_to": str(msg.get("Reply-To", "")),
        "reply_to_email": reply_email,
        "return_path": str(msg.get("Return-Path", "")),
        "return_path_email": return_email,
        "body": body_text,
        "html": "\n".join(html_parts),
        "links": links,
    }

def parse_eml_file(path: str | Path) -> dict[str, Any]:
    p = Path(path)
    if p.stat().st_size > MAX_MESSAGE_BYTES:
        raise ValueError(f"Message exceeds {MAX_MESSAGE_BYTES} bytes")
    return parse_eml_bytes(p.read_bytes())

def normalize_record(record: dict[str, Any]) -> dict[str, Any]:
    """Normalize a CSV/dataset record to the parser's message schema."""
    from_value = str(record.get("from", record.get("sender", "")) or "")
    reply_value = str(record.get("reply_to", "") or "")
    from_name, from_email = _addresses(from_value)
    _, reply_email = _addresses(reply_value)
    body = str(record.get("body", record.get("text", "")) or "")
    html = str(record.get("html", "") or "")
    links = []
    for url in re.findall(r'(?i)\b(?:https?://|www\.)[^\s<>"\']+', body):
        clean = url.rstrip(".,);]")
        links.append({"text": clean, "url": clean})
    if html:
        extractor = _HTMLExtractor()
        try:
            extractor.feed(html)
            links.extend(extractor.links)
            if not body:
                body = " ".join(extractor.text_parts)
        except Exception:
            pass
    return {
        "subject": str(record.get("subject", "") or ""),
        "from": from_value, "from_email": from_email,
        "reply_to": reply_value, "reply_to_email": reply_email,
        "return_path": str(record.get("return_path", "") or ""),
        "return_path_email": _addresses(str(record.get("return_path", "")))[1],
        "body": body, "html": html, "links": links,
    }
