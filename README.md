# PhishLens

## Next.js app (main version)

The web app is a Next.js 16 + TypeScript port of the Python analyzer: same parser, rules, TF-IDF + Logistic
Regression model and 0–100 risk score. The model trains in-process from `data/processed/messages.csv` the first
time it is needed (well under a second). Everything runs locally; no link is ever opened or resolved.

```powershell
npm install
npm run dev        # http://127.0.0.1:3000 (bound to localhost only)
npm test           # unit tests (Vitest)
npm run build; npm start   # production build
```

📄 **شرح المشروع بالعربي:** ملف Word على سطح المكتب («شرح مشروع PhishLens.docx»).

The UI is a simple Arabic paste-and-check page (paste the email, press «افحص»); an `.eml` upload is also available. Batch CSV and model metrics remain available as APIs (`/api/batch`, `/api/model`).

Originally: paste email source, upload `.eml`, batch CSV (with results download), and a model report tab with
test-set metrics against rules-only and majority baselines.

- `src/lib/` — `parser.ts`, `urls.ts`, `rules.ts`, `model.ts`, `training.ts`, `analyze.ts`
- `src/app/api/` — `analyze`, `batch`, `model`, `samples/[name]` route handlers
- `src/components/Analyzer.tsx` — the UI

---

## Original Python version

**Offline phishing email analyzer** built with Python. It parses email headers, body text and links; applies explainable rules; trains a TF-IDF + Logistic Regression model; and combines both into a 0–100 risk score.

## Safety
PhishLens never opens links, resolves domains, or executes attachments. It analyzes strings only and displays links defanged. Maximum email size: 1 MB. A `Likely safe` verdict is not a guarantee.

## 1. Install on Kali Linux

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip
mkdir -p ~/Projects
unzip PhishLens.zip -d ~/Projects/
cd ~/Projects/PhishLens
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

## 2. Generate local synthetic dataset and train

```bash
python -m phishlens.generate_data
python -m phishlens.cli train
```

The generator creates 480 synthetic messages. Training performs campaign-group-aware 70/15/15 splits and reports metrics for the model, rules-only baseline, and majority baseline. Do not claim the model beats baselines unless the measured report proves it.

## 3. Analyze one email

```bash
python -m phishlens.cli analyze samples/sample_phishing.eml
```

## 4. Analyze a CSV batch

CSV columns: `subject`, `body`, `from`, optional `reply_to`, `return_path`, `html`.

```bash
python -m phishlens.cli batch samples/batch.csv --output reports/batch_results.csv
```

## 5. Optional local web interface

```bash
streamlit run app.py --server.address 127.0.0.1
```

Open the local address printed by Streamlit. It binds to localhost only.

## 6. Tests

```bash
python -m pytest -q
```

## Project layout

- `phishlens/parser.py`: MIME and CSV parsing
- `phishlens/urls.py`: URL parsing and defanging
- `phishlens/rules.py`: explainable checks
- `phishlens/model.py`: training, evaluation and word contributions
- `phishlens/combine.py`: risk score and verdict
- `phishlens/cli.py`: command-line interface
- `app.py`: optional local Streamlit interface
- `data/labeling-guide.md`: label policy
- `docs/`: security notes and model card

## Interpretation
- 0–39: Likely safe
- 40–69: Suspicious
- 70–100: Phishing

These are project heuristics, not calibrated probabilities. The model probability is shown separately.
