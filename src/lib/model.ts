// TF-IDF (word 1–2 grams) + L2 logistic regression with balanced class weights.
// Mirrors the scikit-learn pipeline of the original Python version, in plain TypeScript.

export interface SparseVector {
  idx: number[];
  val: number[];
}

export function tokenize(text: string): string[] {
  const normalized = (text ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return normalized.match(/[\p{L}\p{N}_]{2,}/gu) ?? [];
}

export function ngrams(text: string): string[] {
  const tokens = tokenize(text);
  const out = [...tokens];
  for (let i = 0; i + 1 < tokens.length; i++) out.push(`${tokens[i]} ${tokens[i + 1]}`);
  return out;
}

export class TfidfVectorizer {
  vocabulary = new Map<string, number>();
  features: string[] = [];
  idf: number[] = [];

  constructor(private minDf = 2, private maxFeatures = 30000) {}

  fit(docs: string[]): this {
    const df = new Map<string, number>();
    const total = new Map<string, number>();
    for (const doc of docs) {
      const grams = ngrams(doc);
      for (const g of grams) total.set(g, (total.get(g) ?? 0) + 1);
      for (const g of new Set(grams)) df.set(g, (df.get(g) ?? 0) + 1);
    }
    let terms = [...df.keys()].filter((t) => (df.get(t) ?? 0) >= this.minDf);
    if (terms.length > this.maxFeatures) {
      terms = terms.sort((a, b) => (total.get(b) ?? 0) - (total.get(a) ?? 0) || (a < b ? -1 : 1)).slice(0, this.maxFeatures);
    }
    terms.sort();
    const n = docs.length;
    this.features = terms;
    this.vocabulary = new Map(terms.map((t, i) => [t, i]));
    this.idf = terms.map((t) => Math.log((1 + n) / (1 + (df.get(t) ?? 0))) + 1);
    return this;
  }

  transform(doc: string): SparseVector {
    const counts = new Map<number, number>();
    for (const g of ngrams(doc)) {
      const i = this.vocabulary.get(g);
      if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
    }
    const idx = [...counts.keys()].sort((a, b) => a - b);
    const val = idx.map((i) => (counts.get(i) ?? 0) * this.idf[i]);
    const norm = Math.sqrt(val.reduce((s, v) => s + v * v, 0));
    return { idx, val: norm > 0 ? val.map((v) => v / norm) : val };
  }
}

const sigmoid = (z: number) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

export class LogisticRegression {
  coef: number[] = [];
  intercept = 0;

  constructor(private C = 1, private maxIter = 3000) {}

  /** Minimizes C·Σ wᵢ·logloss + ½‖coef‖² by gradient descent (convex, so it converges to the optimum). */
  fit(X: SparseVector[], y: number[], dims: number): this {
    const n = X.length;
    const pos = y.filter((v) => v === 1).length;
    const neg = n - pos;
    // class_weight="balanced": n_samples / (n_classes * count(class))
    const w = y.map((v) => (v === 1 ? n / (2 * pos) : n / (2 * neg)));
    // Lipschitz constant of the gradient -> safe step size.
    let L = 1;
    for (let i = 0; i < n; i++) L += 0.25 * this.C * w[i] * (1 + X[i].val.reduce((s, v) => s + v * v, 0));
    const step = 1 / L;

    const coef = new Array<number>(dims).fill(0);
    let b = 0;
    const grad = new Array<number>(dims).fill(0);
    for (let iter = 0; iter < this.maxIter; iter++) {
      grad.fill(0);
      let gb = 0;
      for (let i = 0; i < n; i++) {
        const xi = X[i];
        let z = b;
        for (let k = 0; k < xi.idx.length; k++) z += coef[xi.idx[k]] * xi.val[k];
        const r = this.C * w[i] * (sigmoid(z) - y[i]);
        gb += r;
        for (let k = 0; k < xi.idx.length; k++) grad[xi.idx[k]] += r * xi.val[k];
      }
      let maxG = Math.abs(gb);
      for (let j = 0; j < dims; j++) {
        const g = grad[j] + coef[j];
        coef[j] -= step * g;
        if (Math.abs(g) > maxG) maxG = Math.abs(g);
      }
      b -= step * gb;
      if (maxG < 1e-6) break;
    }
    this.coef = coef;
    this.intercept = b;
    return this;
  }

  decision(x: SparseVector): number {
    let z = this.intercept;
    for (let k = 0; k < x.idx.length; k++) z += this.coef[x.idx[k]] * x.val[k];
    return z;
  }

  predictProba(x: SparseVector): number {
    return sigmoid(this.decision(x));
  }
}

export interface Contribution {
  term: string;
  contribution: number;
}

export class TextModel {
  readonly vectorizer = new TfidfVectorizer(2, 30000);
  readonly clf = new LogisticRegression(1, 3000);

  fit(docs: string[], y: number[]): this {
    this.vectorizer.fit(docs);
    const X = docs.map((d) => this.vectorizer.transform(d));
    this.clf.fit(X, y, this.vectorizer.features.length);
    return this;
  }

  predictProba(text: string): number {
    return this.clf.predictProba(this.vectorizer.transform(text));
  }

  explainWords(text: string, limit = 8): Contribution[] {
    const x = this.vectorizer.transform(text);
    return x.idx
      .map((i, k) => ({ term: this.vectorizer.features[i], contribution: x.val[k] * this.clf.coef[i] }))
      .filter((c) => c.contribution > 0)
      .sort((a, b) => b.contribution - a.contribution)
      .slice(0, limit)
      .map((c) => ({ term: c.term, contribution: Math.round(c.contribution * 1e4) / 1e4 }));
  }
}

export function messageText(row: { subject?: unknown; body?: unknown }): string {
  return `${row.subject ?? ""} ${row.body ?? ""}`;
}
