import socket
import pytest
from phishlens.parser import normalize_record
from phishlens.rules import analyze_rules

def test_rule_analysis_does_not_open_network(monkeypatch):
    def blocked(*args, **kwargs):
        raise AssertionError("Network access attempted")
    monkeypatch.setattr(socket, "socket", blocked)
    msg = normalize_record({
        "subject":"Urgent account verification",
        "body":"Please verify your password at http://192.0.2.10/login",
        "from":"support@example.test",
        "reply_to":"other@outside.test"
    })
    hits = analyze_rules(msg)
    assert hits
