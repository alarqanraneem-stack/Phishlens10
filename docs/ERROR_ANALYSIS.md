# Error analysis

Run `python -m phishlens.cli train` and inspect `models/model_card.json`.

The included synthetic holdout is intentionally small and patterned. On the current deterministic split, the selected threshold may produce zero or very few errors. **Do not invent false positives or false negatives to fill a report.** Record the actual counts and inspect every available error.

If the holdout has fewer than five false positives or five false negatives:
1. State the actual count.
2. Add a separately labeled challenge set containing realistic edge cases (legitimate password resets, delivery notices, urgent but authentic notices, credential theft attempts with neutral wording, and mismatched links).
3. Review those cases manually and report challenge-set findings separately from untouched test metrics.
4. Add more independently sourced, licensed and campaign-grouped examples before making real-world performance claims.

Synthetic data can make evaluation look unrealistically strong. A perfect test score on this dataset is not evidence of production readiness.
