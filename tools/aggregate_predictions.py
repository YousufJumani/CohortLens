#!/usr/bin/env python3
"""Convert local binary prediction rows into aggregate CohortLens CSV results.

No third-party dependencies. Each input row represents an observation, not
necessarily a unique individual. Only aggregate output is written.
"""
from __future__ import annotations

import argparse
import csv
import math
import sys
from collections import defaultdict
from pathlib import Path
from typing import Iterable, TextIO

Prediction = tuple[int, float]
REQUIRED = {"experiment", "cohort", "label", "score"}


def metrics(predictions: list[Prediction]) -> dict[str, float]:
    """Tie-aware AUROC, average precision (AUPRC/AP), Brier score.

    AUROC is the Mann–Whitney comparison probability with half-credit for
    tied pairs. AP is the stepwise precision-recall integral, grouping equal
    thresholds; it is not trapezoidal PR area. Both discrimination metrics
    are omitted if either binary class is absent.
    """
    if not predictions:
        raise ValueError("Cannot summarize an empty group.")
    positives = sum(label for label, _ in predictions)
    negatives = len(predictions) - positives
    brier = sum((score - label) ** 2 for label, score in predictions) / len(predictions)
    result = {"BRIER": brier}
    if not positives or not negatives:
        return result
    by_score: dict[float, list[int]] = defaultdict(lambda: [0, 0])
    for label, score in predictions:
        by_score[score][label] += 1
    lower_negative = 0
    concordance = 0.0
    for score in sorted(by_score):
        negative, positive = by_score[score]
        concordance += positive * (lower_negative + 0.5 * negative)
        lower_negative += negative
    tp = fp = 0
    ap = 0.0
    for score in sorted(by_score, reverse=True):
        negative, positive = by_score[score]
        tp += positive
        fp += negative
        ap += (positive / positives) * (tp / (tp + fp))
    return {"AUROC": concordance / (positives * negatives), "AUPRC": ap, **result}


def aggregate(reader: Iterable[dict[str, str]]) -> dict[tuple[str, str], list[Prediction]]:
    groups: dict[tuple[str, str], list[Prediction]] = defaultdict(list)
    for number, row in enumerate(reader, start=2):
        experiment = (row.get("experiment") or "").strip()
        cohort = (row.get("cohort") or "").strip()
        label = (row.get("label") or "").strip()
        if not experiment or not cohort or len(experiment) > 100 or len(cohort) > 100 or any(c in experiment + cohort for c in "\r\n"):
            raise ValueError(f"Row {number}: invalid experiment or cohort label.")
        if label not in {"0", "1"}:
            raise ValueError(f"Row {number}: label must be 0 or 1.")
        try:
            score = float(row.get("score") or "")
        except ValueError as exc:
            raise ValueError(f"Row {number}: score must be numeric.") from exc
        if not math.isfinite(score) or not 0 <= score <= 1:
            raise ValueError(f"Row {number}: score must be between 0 and 1.")
        groups[(experiment, cohort)].append((int(label), score))
    if not groups:
        raise ValueError("Input contains no prediction rows.")
    return groups


def safe_label(value: str) -> str:
    """Protect spreadsheet readers from formula-capable leading characters."""
    return "'" + value if value.lstrip().startswith(("=", "+", "-", "@")) else value


def convert(input_file: TextIO, output_file: TextIO) -> tuple[int, int]:
    reader = csv.DictReader(input_file)
    missing = REQUIRED - set(reader.fieldnames or ())
    if missing:
        raise ValueError("Missing input columns: " + ", ".join(sorted(missing)))
    groups = aggregate(reader)
    output = []
    skipped = 0
    for (experiment, cohort), values in sorted(groups.items()):
        result = metrics(values)
        if "AUROC" not in result:
            skipped += 1
        for metric, value in result.items():
            output.append((safe_label(experiment), safe_label(cohort), metric, f"{value:.8f}", len(values), "", ""))
    if len(output) > 2_000:
        raise ValueError("Aggregate output exceeds dashboard limit of 2,000 rows.")
    writer = csv.writer(output_file)
    writer.writerow(("experiment", "cohort", "metric", "value", "n", "ci_low", "ci_high"))
    writer.writerows(output)
    return len(output), skipped


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="CSV containing experiment, cohort, label, score")
    parser.add_argument("output", type=Path, help="New aggregate CSV (existing files are not overwritten)")
    args = parser.parse_args()
    try:
        import io
        buffer = io.StringIO()
        with args.input.open(encoding="utf-8-sig", newline="") as source:
            count, skipped = convert(source, buffer)
        with args.output.open("x", encoding="utf-8", newline="") as target:
            target.write(buffer.getvalue())
        print(f"Wrote {count} aggregate rows to {args.output}.")
        if skipped:
            print(f"Note: omitted AUROC and AP for {skipped} cohort/experiment groups lacking both classes.")
    except (ValueError, OSError, csv.Error) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
