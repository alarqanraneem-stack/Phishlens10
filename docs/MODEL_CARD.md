# PhishLens model card

## Intended use
Educational triage of English-language sample emails in an offline environment.

## Out of scope
Production mail gateway decisions, attachment malware analysis, Arabic classification, and definitive safety guarantees.

## Model
Scikit-learn Pipeline: word-level TF-IDF (1–2 grams) + Logistic Regression with balanced class weights.

## Data
400+ locally generated synthetic messages across campaign groups. Domains use `.example.com`, `.test`, and reserved documentation IP ranges. Synthetic patterns can be easier than real phishing.

## Evaluation
Run `python -m phishlens.cli train`. The report records group-aware train/validation/test counts, selected validation threshold, per-class classification report, and metrics for model, rules-only, and majority-class baselines. The untouched test set is evaluated once per training run.

## Limitations
Synthetic data does not represent the full diversity of real email. Scores are heuristic, can produce false positives and false negatives, and must not be interpreted as certainty. Add licensed, carefully labeled real-world datasets before claiming real-world performance.
