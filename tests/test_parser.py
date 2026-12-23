from phishlens.parser import parse_eml_bytes, normalize_record

def test_parse_plain_email():
    raw = b"From: sender@example.com\nTo: user@example.com\nSubject: Hello\n\nVisit https://example.com/path"
    msg = parse_eml_bytes(raw)
    assert msg["subject"] == "Hello"
    assert msg["from_email"] == "sender@example.com"
    assert any("example.com" in x["url"] for x in msg["links"])

def test_parse_html_link():
    raw = b'From: a@example.com\nSubject: Link\nContent-Type: text/html; charset=utf-8\n\n<a href="https://evil.example.test">https://good.example.com</a>'
    msg = parse_eml_bytes(raw)
    assert msg["links"][0]["url"] == "https://evil.example.test"

def test_size_limit():
    import pytest
    from phishlens.parser import MAX_MESSAGE_BYTES
    with pytest.raises(ValueError):
        parse_eml_bytes(b"A" * (MAX_MESSAGE_BYTES + 1))

def test_normalize_record():
    msg = normalize_record({"subject":"x", "body":"go https://example.com", "from":"a@example.com"})
    assert msg["from_email"] == "a@example.com"
    assert len(msg["links"]) == 1
