# Laya evaluation (October 2026)

Historical record, not a setup guide or a current validation: it explains the October 2026 evidence behind shipping no
Laya cutoff as a default. Configure cutoffs in [config.md](config.md#decision-models). Jev keeps TypeSafe's documented
0.5 starting point, unmeasured here. A different Laya endpoint, version or checkpoint is outside this record.

## Terms

- **Gate**: whether memory is searched at all ("does this message need stored memory?").
- **Relevance**: whether a candidate note is kept ("would this note help answer the message?").
- **AUC**: the probability that a positive ranks above a negative; 0.5 is chance, so a gate near 0.5 separates nothing.

## Results

Measured against live `laya-serve` 0.4.8 (checkpoint `multilingual`, revision `7b928d82`, CPU) through `decideMemory`
(gate) and `scoreCandidates` (relevance). The measurement was made in pi; prompts, fixtures and client were copied
unchanged (`src/services/decision-model/prompts.ts`, `tests/helpers/gate-fixtures.ts`,
`tests/helpers/relevance-fixtures.ts`, `src/services/decision-model/laya.ts`).

| question (items) | variant | all-items AUC | holdout AUC (95%) |
| --- | --- | ---: | ---: |
| gate (60) | plain | 0.501 | 0.551 (0.34–0.76) |
| gate (60) | labels A/B | 0.589 | 0.476 (0.27–0.69) |
| relevance (48) | plain | 0.762 | 0.807 (0.62–0.99) |
| relevance (48) | labels A/B | 0.676 | 0.746 (0.54–0.96) |

Variants: plain omits `labels`; labels A/B sends `labels: {"true":"A","false":"B"}`. The shipped gate uses labels and
relevance does not; neither choice is settled.

| relevance cutoff | plain precision / recall | labels A/B precision / recall |
| ---: | ---: | ---: |
| 0.2 | 73% / 80% | 45% / 100% |
| 0.5 | 86% / 60% | 53% / 90% |

With labels the distribution shifts up: 0.2 keeps 100% recall at 45% precision. Plain relevance ranks better and keeps
negatives low.

The gate's holdout AUC interval includes 0.5, so it does not support a default.

## Verdict

- **No Laya default.** The gate is at chance (all-items AUC 0.50 plain and 0.59 labels; intervals include 0.5), and
  relevance has only 10 holdout positives. Set `gateThreshold` and `relevanceThreshold` explicitly.
- **0.2 relevance for plain `noul` is a low-confidence historical proposal, not a default.** It is the best F1 cutoff
  on the fit half; the holdout gives 73% precision and 80% recall on 10 positives. Do not apply it without a larger set.

## Method and limits

- **Dates and origin.** Measured 2026-10-16 and rerun 2026-10-17 in the pi project this one is ported from, through
  the real client code; the numbers above are as measured there.
- **Data and split.** Fixtures are synthetic and hand-written, half Portuguese and half English. Gate: 60 messages
  (30 need memory, 30 self-contained; holdout 15/15). Relevance: 48 pairs (20 relevant, 20 unrelated, 8 hard
  negatives; 24 fit and 24 holdout, 10 positives each). The cutoff is chosen on the fit half (best F1 over
  0.05–0.95) and reported on the holdout, following TypeSafe's
  [threshold guidance](https://docs.typesafe.ai/cookbooks/basic_memory.md).
- **Limits.** Only the `multilingual` checkpoint on CPU with `max_len` 8192 and `head_max_len` 192; `english` and
  `typed-decisions` were loaded but not measured. Messages are single turns. With 60 and 48 examples (holdout 30
  and 24), intervals are wide; repeat the measurement on your own traffic before fixing a cutoff.

## Reproduce

```sh
npx vitest run --project model tests/services/decision-model/thresholds.model.test.ts
```

The test is `tests/services/decision-model/thresholds.model.test.ts`; it skips with a reason when no server answers.
