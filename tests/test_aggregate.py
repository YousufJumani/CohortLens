import csv
import io
import unittest
from tools.aggregate_predictions import convert, metrics


class AggregateTests(unittest.TestCase):
    def test_perfect(self):
        result = metrics([(1, 1.), (0, 0.), (1, 0.9), (0, 0.1)])
        self.assertEqual(result["AUROC"], 1.)
        self.assertEqual(result["AUPRC"], 1.)
        self.assertAlmostEqual(result["BRIER"], 0.005)

    def test_tied_and_reversed(self):
        self.assertEqual(metrics([(1, 0.5), (0, 0.5)])["AUROC"], 0.5)
        self.assertEqual(metrics([(1, 0.5), (0, 0.5)])["AUPRC"], 0.5)
        self.assertEqual(metrics([(1, 0.), (0, 1.)])["AUROC"], 0.)
        self.assertEqual(metrics([(1, 0.), (0, 1.)])["AUPRC"], 0.5)

    def test_auc_matches_explicit_pair_enumeration(self):
        rows = [(1, .9), (1, .1), (1, .4), (0, .1), (0, .8), (0, .4)]
        pos = [score for label, score in rows if label]
        neg = [score for label, score in rows if not label]
        direct = sum((p > n) + .5 * (p == n) for p in pos for n in neg) / (len(pos)*len(neg))
        self.assertAlmostEqual(metrics(rows)["AUROC"], direct)

    def test_single_class(self):
        self.assertEqual(metrics([(1, .5), (1, .5)]), {"BRIER": .25})

    def test_aggregate_schema_and_counts(self):
        target = io.StringIO()
        count, skipped = convert(io.StringIO(
            "experiment,cohort,label,score\nRef,Site A,1,.9\nRef,Site A,0,.2\nCandidate,Site A,1,.7\n"
        ), target)
        self.assertEqual((count, skipped), (4, 1))
        rows = list(csv.DictReader(io.StringIO(target.getvalue())))
        self.assertTrue(all(row["ci_low"] == "" for row in rows))
        self.assertEqual([row["n"] for row in rows if row["experiment"] == "Ref"], ["2"]*3)

    def test_invalid_score_rejected_without_partial_csv(self):
        target = io.StringIO()
        with self.assertRaises(ValueError):
            convert(io.StringIO("experiment,cohort,label,score\nRef,A,1,.9\nRef,A,0,NaN\n"), target)
        self.assertEqual(target.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
