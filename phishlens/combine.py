from __future__ import annotations
from .model import load_model, explain_words, message_text
from .rules import analyze_rules, rules_risk
from .urls import defang_url

def analyze_message(message: dict, model=None, threshold=0.5) -> dict:
    if model is None:
        model = load_model()
    text = message_text(message)
    probability = float(model.predict_proba([text])[0][1])
    hits = analyze_rules(message)
    rule_score = rules_risk(hits)
    # Weighted combination: model probability contributes 60%, transparent rules 40%.
    risk = round(0.60 * probability * 100 + 0.40 * rule_score)
    if risk >= 70:
        verdict = "Phishing"
    elif risk >= 40:
        verdict = "Suspicious"
    else:
        verdict = "Likely safe"
    links = [{"visible_text": x.get("text", ""), "defanged_url": defang_url(x.get("url", ""))}
             for x in message.get("links", [])]
    return {
        "verdict": verdict, "risk_score": int(max(0, min(100, risk))),
        "model_probability": round(probability, 4), "rules_score": rule_score,
        "rules_fired": hits, "contributing_words": explain_words(model, text),
        "links": links,
    }
