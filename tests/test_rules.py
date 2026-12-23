from phishlens.rules import analyze_rules
from phishlens.parser import normalize_record

def test_ip_host_rule():
    msg = normalize_record({"subject":"hello", "body":"visit http://192.0.2.5/login", "from":"a@example.com"})
    assert "URL_IP_HOST" in {x["id"] for x in analyze_rules(msg)}

def test_reply_to_mismatch():
    msg = normalize_record({"subject":"hello", "body":"", "from":"a@example.com", "reply_to":"b@outside.test"})
    assert "REPLY_TO_MISMATCH" in {x["id"] for x in analyze_rules(msg)}

def test_urgency_rule():
    msg = normalize_record({"subject":"Urgent final warning", "body":"Act now", "from":"a@example.com"})
    assert "SUSPICIOUS_URGENCY" in {x["id"] for x in analyze_rules(msg)}
