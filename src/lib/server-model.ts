import "server-only";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parseDataset, trainFromRows, type TrainedModel } from "./training";

export const DATASET_PATH = path.join(process.cwd(), "data", "processed", "messages.csv");

// Cached on globalThis so dev-mode hot reloads don't retrain on every request.
// The cache is keyed by the dataset's modification time: regenerate the CSV and the
// next request retrains automatically, without restarting the server.
const g = globalThis as unknown as { __phishlensModel?: { key: number; model: Promise<TrainedModel> } };

/** Trains once per dataset version from the local CSV (takes well under a second). */
export async function getModel(): Promise<TrainedModel> {
  const key = (await stat(DATASET_PATH)).mtimeMs;
  if (!g.__phishlensModel || g.__phishlensModel.key !== key) {
    const model = readFile(DATASET_PATH, "utf8").then((csv) => trainFromRows(parseDataset(csv)));
    g.__phishlensModel = { key, model };
    model.catch(() => {
      if (g.__phishlensModel?.model === model) g.__phishlensModel = undefined; // allow retry
    });
  }
  return g.__phishlensModel.model;
}
