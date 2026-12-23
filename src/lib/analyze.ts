// Combines the model probability and the transparent rules into a 0–100 risk score.
import type { Contribution, TextModel } from "./model";
import { messageText } from "./model";
import type { Message } from "./parser";
import { analyzeRules, rulesRisk, type RuleHit } from "./rules";
import { defangUrl } from "./urls";

export type Verdict = "Phishing" | "Suspicious" | "Likely safe";

export interface AnalysisResult {
  verdict: Verdict;
  riskScore: number;
  modelProbability: number;
  modelFlagged: boolean;
  threshold: number;
  rulesScore: number;
  rulesFired: RuleHit[];
  contributingWords: Contribution[];
  links: { visibleText: string; defangedUrl: string }[];
}

export function verdictFor(risk: number): Verdict {
  if (risk >= 70) return "Phishing";
  if (risk >= 40) return "Suspicious";
  return "Likely safe";
}

export function analyzeMessage(message: Message, model: TextModel, threshold = 0.5): AnalysisResult {
  const text = messageText(message);
  const probability = model.predictProba(text);
  const hits = analyzeRules(message);
  const rulesScore = rulesRisk(hits);
  // Weighted combination: model probability contributes 60%, transparent rules 40%.
  const risk = Math.max(0, Math.min(100, Math.round(0.6 * probability * 100 + 0.4 * rulesScore)));
  return {
    verdict: verdictFor(risk),
    riskScore: risk,
    modelProbability: Math.round(probability * 1e4) / 1e4,
    modelFlagged: probability >= threshold,
    threshold,
    rulesScore,
    rulesFired: hits,
    contributingWords: model.explainWords(text),
    links: message.links.map((l) => ({ visibleText: l.text ?? "", defangedUrl: defangUrl(l.url ?? "") })),
  };
}
