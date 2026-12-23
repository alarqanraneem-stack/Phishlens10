from __future__ import annotations
from pathlib import Path
import json
import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.model_selection import GroupShuffleSplit
from sklearn.dummy import DummyClassifier
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, classification_report
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

MODEL_PATH = Path("models/phishlens.joblib")
META_PATH = Path("models/model_card.json")

def message_text(row) -> str:
    return f"{row.get('subject','')} {row.get('body','')}"

def build_pipeline():
    return Pipeline([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_features=30000, strip_accents="unicode")),
        ("clf", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42))
    ])

def _metrics(y_true, pred):
    return {
        "accuracy": round(float(accuracy_score(y_true, pred)), 4),
        "precision": round(float(precision_score(y_true, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, pred, zero_division=0)), 4),
    }

def train_model(dataset_path="data/processed/messages.csv"):
    df = pd.read_csv(dataset_path).fillna("")
    required = {"subject", "body", "label", "campaign"}
    missing = required - set(df.columns)
    if missing:
        raise ValueError(f"Dataset missing columns: {sorted(missing)}")
    df = df[df.label.isin(["phishing", "legitimate"])].copy()
    df["y"] = (df.label == "phishing").astype(int)
    # Group-aware 70/15/15 split. Related campaign templates never cross splits.
    gss1 = GroupShuffleSplit(n_splits=1, test_size=0.30, random_state=42)
    train_idx, hold_idx = next(gss1.split(df, df.y, groups=df.campaign))
    hold = df.iloc[hold_idx]
    gss2 = GroupShuffleSplit(n_splits=1, test_size=0.50, random_state=43)
    val_rel, test_rel = next(gss2.split(hold, hold.y, groups=hold.campaign))
    val_idx, test_idx = hold.index[val_rel], hold.index[test_rel]
    train, val, test = df.iloc[train_idx], df.loc[val_idx], df.loc[test_idx]
    if train.y.nunique() < 2 or val.y.nunique() < 2 or test.y.nunique() < 2:
        raise ValueError("A split contains only one class. Add more balanced campaign groups and retry.")

    X_train = [message_text(r) for _, r in train.iterrows()]
    X_val = [message_text(r) for _, r in val.iterrows()]
    X_test = [message_text(r) for _, r in test.iterrows()]
    y_train, y_val, y_test = train.y, val.y, test.y

    model = build_pipeline()
    model.fit(X_train, y_train)
    val_prob = model.predict_proba(X_val)[:, 1]
    # Select the highest threshold that keeps recall >= 0.90 when possible.
    candidates = [i / 100 for i in range(90, 9, -1)]
    threshold = 0.5
    # Choose the highest threshold that still meets recall >= 0.90 (the lowest one flags everything).
    for t in candidates:
        pred = (val_prob >= t).astype(int)
        if recall_score(y_val, pred, zero_division=0) >= 0.90:
            threshold = t
            break

    test_prob = model.predict_proba(X_test)[:, 1]
    model_pred = (test_prob >= threshold).astype(int)
    majority = DummyClassifier(strategy="most_frequent").fit(X_train, y_train)
    majority_pred = majority.predict(X_test)

    # Rules-only baseline, using the exact same transparent rule engine as inference.
    from .parser import normalize_record
    from .rules import analyze_rules, rules_risk
    rules_pred = []
    for _, row in test.iterrows():
        msg = normalize_record(row.to_dict())
        rules_pred.append(int(rules_risk(analyze_rules(msg)) >= 35))

    results = {
        "split_counts": {"train": len(train), "validation": len(val), "test": len(test)},
        "campaign_counts": {"train": int(train.campaign.nunique()), "validation": int(val.campaign.nunique()), "test": int(test.campaign.nunique())},
        "threshold": round(float(threshold), 2),
        "model": _metrics(y_test, model_pred),
        "rules_only": _metrics(y_test, rules_pred),
        "majority_baseline": _metrics(y_test, majority_pred),
        "classification_report": classification_report(y_test, model_pred, target_names=["legitimate", "phishing"], zero_division=0),
        "test_errors": [],
    }
    for i, (_, row) in enumerate(test.iterrows()):
        actual = int(row.y)
        predicted = int(model_pred[i])
        if actual != predicted and len(results["test_errors"]) < 20:
            results["test_errors"].append({
                "subject": row.subject, "actual": "phishing" if actual else "legitimate",
                "predicted": "phishing" if predicted else "legitimate", "body": str(row.body)[:500]
            })

    Path("models").mkdir(exist_ok=True)
    joblib.dump(model, MODEL_PATH)
    META_PATH.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    return results

def load_model(path=MODEL_PATH):
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError("Model not found. Run: python -m phishlens.cli train")
    return joblib.load(p)

def explain_words(model, text, limit=8):
    try:
        vectorizer = model.named_steps["tfidf"]
        clf = model.named_steps["clf"]
        matrix = vectorizer.transform([text])
        feature_names = vectorizer.get_feature_names_out()
        coefs = clf.coef_[0]
        indices = matrix.indices
        contributions = [(feature_names[i], float(matrix[0, i] * coefs[i])) for i in indices]
        positive = sorted((x for x in contributions if x[1] > 0), key=lambda x: x[1], reverse=True)
        return [{"term": term, "contribution": round(value, 4)} for term, value in positive[:limit]]
    except Exception:
        return []
