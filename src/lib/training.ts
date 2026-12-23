// Group-aware 70/15/15 training and evaluation, cached per server process.
import Papa from "papaparse";
import { TextModel, messageText } from "./model";
import { normalizeRecord } from "./parser";
import { analyzeRules, rulesRisk } from "./rules";

export interface DatasetRow {
  subject: string;
  body: string;
  html?: string;
  from?: string;
  reply_to?: string;
  return_path?: string;
  label: string;
  campaign: string;
}

export interface Metrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface ClassReport {
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface TrainingReport {
  splitCounts: { train: number; validation: number; test: number };
  campaignCounts: { train: number; validation: number; test: number };
  threshold: number;
  model: Metrics;
  rulesOnly: Metrics;
  majorityBaseline: Metrics;
  classificationReport: { legitimate: ClassReport; phishing: ClassReport };
  testErrors: { subject: string; actual: string; predicted: string; body: string }[];
  vocabularySize: number;
  trainedAt: string;
}

export interface TrainedModel {
  model: TextModel;
  report: TrainingReport;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

function confusion(yTrue: number[], pred: number[], positive = 1) {
  let tp = 0, fp = 0, fn = 0;
  yTrue.forEach((t, i) => {
    const p = pred[i];
    if (p === positive && t === positive) tp++;
    else if (p === positive) fp++;
    else if (t === positive) fn++;
  });
  return { tp, fp, fn };
}

function classScores(yTrue: number[], pred: number[], positive: number) {
  const { tp, fp, fn } = confusion(yTrue, pred, positive);
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { precision, recall, f1 };
}

export function metrics(yTrue: number[], pred: number[]): Metrics {
  const { precision, recall, f1 } = classScores(yTrue, pred, 1);
  const accuracy = yTrue.length ? yTrue.filter((t, i) => t === pred[i]).length / yTrue.length : 0;
  return { accuracy: r4(accuracy), precision: r4(precision), recall: r4(recall), f1: r4(f1) };
}

/** Deterministic PRNG so the split is reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Split rows by campaign so related templates never cross train/validation/test. */
function groupSplit<T extends { campaign: string }>(rows: T[], testSize: number, seed: number): [T[], T[]] {
  const groups = [...new Set(rows.map((r) => r.campaign))].sort();
  const rand = mulberry32(seed);
  for (let i = groups.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [groups[i], groups[j]] = [groups[j], groups[i]];
  }
  const nTest = Math.ceil(testSize * groups.length);
  const testGroups = new Set(groups.slice(0, nTest));
  return [rows.filter((r) => !testGroups.has(r.campaign)), rows.filter((r) => testGroups.has(r.campaign))];
}

const hasBothClasses = (rows: { label: string }[]) => new Set(rows.map((r) => r.label)).size === 2;

export function parseDataset(csv: string): DatasetRow[] {
  const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  const cols = new Set(parsed.meta.fields ?? []);
  const missing = ["subject", "body", "label", "campaign"].filter((c) => !cols.has(c));
  if (missing.length) throw new Error(`Dataset missing columns: ${missing.join(", ")}`);
  return parsed.data
    .map((r) => ({ ...r, subject: r.subject ?? "", body: r.body ?? "", label: r.label ?? "", campaign: r.campaign ?? "" }))
    .filter((r) => r.label === "phishing" || r.label === "legitimate");
}

export function trainFromRows(rows: DatasetRow[]): TrainedModel {
  // Try a few seeds in case a split ends up with only one class (small datasets).
  let split: [DatasetRow[], DatasetRow[], DatasetRow[]] | null = null;
  for (let s = 0; s < 50 && !split; s++) {
    const [train, hold] = groupSplit(rows, 0.3, 42 + s);
    const [val, test] = groupSplit(hold, 0.5, 43 + s);
    if (hasBothClasses(train) && hasBothClasses(val) && hasBothClasses(test)) split = [train, val, test];
  }
  if (!split) throw new Error("A split contains only one class. Add more balanced campaign groups and retry.");
  const [train, val, test] = split;
  const yOf = (rs: DatasetRow[]) => rs.map((r) => (r.label === "phishing" ? 1 : 0));
  const yTrain = yOf(train), yVal = yOf(val), yTest = yOf(test);

  const model = new TextModel().fit(train.map(messageText), yTrain);

  // Highest threshold that still keeps validation recall >= 0.90: few missed phishing emails,
  // without the needless false alarms of a lower threshold (the lowest one simply flags everything).
  const valProb = val.map((r) => model.predictProba(messageText(r)));
  let threshold = 0.5;
  for (let t = 90; t >= 10; t--) {
    const pred = valProb.map((p) => (p >= t / 100 ? 1 : 0));
    if (classScores(yVal, pred, 1).recall >= 0.9) {
      threshold = t / 100;
      break;
    }
  }

  const testProb = test.map((r) => model.predictProba(messageText(r)));
  const modelPred = testProb.map((p) => (p >= threshold ? 1 : 0));
  const majorityClass = yTrain.filter((v) => v === 1).length > yTrain.length / 2 ? 1 : 0;
  const majorityPred = yTest.map(() => majorityClass);
  const rulesPred = test.map((r) => (rulesRisk(analyzeRules(normalizeRecord(r as unknown as Record<string, unknown>))) >= 35 ? 1 : 0));

  const report = (positive: number): ClassReport => {
    const s = classScores(yTest, modelPred, positive);
    return { precision: r4(s.precision), recall: r4(s.recall), f1: r4(s.f1), support: yTest.filter((v) => v === positive).length };
  };

  const testErrors: TrainingReport["testErrors"] = [];
  test.forEach((r, i) => {
    if (yTest[i] !== modelPred[i] && testErrors.length < 20) {
      testErrors.push({
        subject: r.subject,
        actual: yTest[i] ? "phishing" : "legitimate",
        predicted: modelPred[i] ? "phishing" : "legitimate",
        body: String(r.body).slice(0, 500),
      });
    }
  });

  const campaigns = (rs: DatasetRow[]) => new Set(rs.map((r) => r.campaign)).size;
  return {
    model,
    report: {
      splitCounts: { train: train.length, validation: val.length, test: test.length },
      campaignCounts: { train: campaigns(train), validation: campaigns(val), test: campaigns(test) },
      threshold,
      model: metrics(yTest, modelPred),
      rulesOnly: metrics(yTest, rulesPred),
      majorityBaseline: metrics(yTest, majorityPred),
      classificationReport: { legitimate: report(0), phishing: report(1) },
      testErrors,
      vocabularySize: model.vectorizer.features.length,
      trainedAt: new Date().toISOString(),
    },
  };
}
