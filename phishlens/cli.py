from __future__ import annotations
import argparse, json, csv
from pathlib import Path
import pandas as pd
from .parser import parse_eml_file, normalize_record
from .model import train_model, load_model
from .combine import analyze_message

def print_report(result, subject=""):
    print("=" * 68)
    print("PhishLens | Passive Offline Email Analysis")
    if subject: print(f"Subject: {subject}")
    print(f"Verdict: {result['verdict']}")
    print(f"Risk score: {result['risk_score']}/100")
    print(f"Model probability: {result['model_probability']:.1%}")
    print(f"Rules score: {result['rules_score']}/100")
    print("\nRules fired:")
    if result["rules_fired"]:
        for rule in result["rules_fired"]:
            print(f" - [{rule['id']}] {rule['description']} | evidence: {rule['evidence']}")
    else:
        print(" - None")
    print("\nWords contributing to model score:")
    for item in result["contributing_words"]:
        print(f" - {item['term']} ({item['contribution']:+.4f})")
    print("\nLinks (defanged; do not open):")
    for link in result["links"]:
        print(f" - {link['defanged_url']}")
    print("=" * 68)

def main():
    parser = argparse.ArgumentParser(prog="phishlens", description="Offline phishing email analyzer")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("train", help="Train and evaluate the local text model")
    one = sub.add_parser("analyze", help="Analyze one .eml file")
    one.add_argument("file")
    batch = sub.add_parser("batch", help="Analyze a CSV file")
    batch.add_argument("file")
    batch.add_argument("--output", default="reports/batch_results.csv")
    args = parser.parse_args()

    if args.command == "train":
        results = train_model()
        print(json.dumps(results, indent=2, ensure_ascii=False))
        print("\nModel saved locally in models/")
    elif args.command == "analyze":
        msg = parse_eml_file(args.file)
        result = analyze_message(msg)
        print_report(result, msg.get("subject", ""))
    elif args.command == "batch":
        df = pd.read_csv(args.file).fillna("")
        model = load_model()
        rows = []
        for index, row in df.iterrows():
            msg = normalize_record(row.to_dict())
            result = analyze_message(msg, model=model)
            rows.append({
                "row": index + 1, "subject": msg["subject"], "verdict": result["verdict"],
                "risk_score": result["risk_score"], "model_probability": result["model_probability"],
                "rules_score": result["rules_score"],
                "rules_fired": ";".join(x["id"] for x in result["rules_fired"]),
                "defanged_links": ";".join(x["defanged_url"] for x in result["links"]),
            })
        Path(args.output).parent.mkdir(parents=True, exist_ok=True)
        pd.DataFrame(rows).to_csv(args.output, index=False)
        print(f"Analyzed {len(rows)} messages. Report: {args.output}")

if __name__ == "__main__":
    main()
