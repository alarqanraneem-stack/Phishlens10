from urllib.parse import urlsplit
import ipaddress
import re

SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "is.gd", "ow.ly", "buff.ly", "cutt.ly", "rebrand.ly"}

def parse_url(raw: str):
    value = (raw or "").strip()
    if not value:
        return None
    if value.startswith("//"):
        value = "http:" + value
    elif value.lower().startswith("www."):
        value = "http://" + value
    elif not re.match(r"(?i)^https?://", value):
        return None
    try:
        parts = urlsplit(value)
        host = (parts.hostname or "").lower().rstrip(".")
        return parts, host
    except ValueError:
        return None

def defang_url(raw: str) -> str:
    value = (raw or "").replace("https://", "hxxps://").replace("http://", "hxxp://")
    value = value.replace(".", "[.]")
    return value

def host_is_ip(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return False

def url_features(raw: str) -> dict:
    parsed = parse_url(raw)
    if not parsed:
        return {"valid": False}
    parts, host = parsed
    labels = host.split(".") if host else []
    return {
        "valid": True,
        "host": host,
        "ip_host": host_is_ip(host),
        "punycode": "xn--" in host,
        "many_subdomains": len(labels) >= 5,
        "at_symbol": "@" in parts.netloc,
        "shortener": host in SHORTENERS,
        "https": parts.scheme.lower() == "https",
    }
