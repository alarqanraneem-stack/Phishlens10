from phishlens.urls import defang_url, url_features

def test_defang():
    assert defang_url("https://example.com/a") == "hxxps://example[.]com/a"

def test_punycode():
    assert url_features("https://xn--example-ova.test")["punycode"]

def test_at_symbol():
    assert url_features("http://trusted.test@evil.test")["at_symbol"]
