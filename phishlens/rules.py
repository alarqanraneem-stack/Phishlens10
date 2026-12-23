from __future__ import annotations
from urllib.parse import unquote
import re
from .urls import url_features, parse_url

RULES = {
    "URL_IP_HOST": ("URL uses an IP address instead of a domain", 22),
    "URL_PUNYCODE": ("URL contains punycode, which can disguise a domain name", 20),
    "URL_MANY_SUBDOMAINS": ("URL has an unusually deep subdomain structure", 12),
    "URL_AT_SYMBOL": ("URL contains @ in its authority section", 22),
    "URL_SHORTENER": ("URL uses a known link-shortening service", 12),
    "LINK_TEXT_MISMATCH": ("Visible link text does not match its destination", 25),
    "REPLY_TO_MISMATCH": ("Reply-To domain differs from the sender domain", 22),
    "SUSPICIOUS_URGENCY": ("Message uses urgent or threatening language", 8),
    "CREDENTIAL_REQUEST": ("Message asks for credentials or payment details", 12),
}

def domain_of(address: str) -> str:
    return address.rsplit("@", 1)[-1].lower().strip(" >") if "@" in address else ""

def analyze_rules(message: dict) -> list[dict]:
    hits = []
    def add(rule_id, evidence):
        description, weight = RULES[rule_id]
        hits.append({"id": rule_id, "description": description, "weight": weight, "evidence": str(evidence)[:240]})

    for link in message.get("links", []):
        raw = str(link.get("url", ""))
        f = url_features(raw)
        if not f.get("valid"):
            continue
        if f["ip_host"]: add("URL_IP_HOST", raw)
        if f["punycode"]: add("URL_PUNYCODE", raw)
        if f["many_subdomains"]: add("URL_MANY_SUBDOMAINS", raw)
        if f["at_symbol"]: add("URL_AT_SYMBOL", raw)
        if f["shortener"]: add("URL_SHORTENER", raw)
        visible = unquote(str(link.get("text", ""))).strip().lower()
        host = f["host"]
        # Compare URL-like visible text to the actual host; avoid flagging generic CTA text.
        visible_host = visible.replace("https://", "").replace("http://", "").split("/")[0]
        if visible_host.startswith("www."): visible_host = visible_host[4:]
        if visible_host and ("." in visible_host) and visible_host != host and not host.endswith("." + visible_host):
            add("LINK_TEXT_MISMATCH", f"visible={link.get('text','')} | target={raw}")

    sender_domain = domain_of(message.get("from_email", ""))
    reply_domain = domain_of(message.get("reply_to_email", ""))
    if sender_domain and reply_domain and sender_domain != reply_domain:
        add("REPLY_TO_MISMATCH", f"From={sender_domain}; Reply-To={reply_domain}")

    text = (message.get("subject", "") + " " + message.get("body", "")).lower()
    if re.search(r"\b(urgent|immediately|within 24 hours|account suspended|final warning|act now)\b", text):
        add("SUSPICIOUS_URGENCY", "Urgency or threat language found")
    if re.search(r"\b(password|login credentials|credit card|bank details|verify your account)\b", text):
        add("CREDENTIAL_REQUEST", "Credential or payment language found")
    return hits

def rules_risk(hits: list[dict]) -> int:
    # Saturating weighted score prevents many repeated links from producing >100.
    total = sum(int(x["weight"]) for x in hits)
    return min(100, total)
