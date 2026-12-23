"""Standard-library tests for the independent offline decision analysis."""
import unittest

from analysis.mcda import bootstrap, observed_matrix


def fixture():
    profile = dict(criteria=["ReturnRate", "MentalEffort", "ActiveTime", "Fatigue"],
                   weights=[40, 30, 30, 0])
    config = dict(primaryMcda=profile, modelLock=dict(minWorkers=4, minOrders=10,
                                                   minCell=2, replicates=100))
    rows = [dict(workerCluster=w, promptShown=shown, eligible=True, returned=w % 2,
                 effort=3 + shown, activeMs=10 + w + (1 - shown) * 2)
            for w in range(6) for shown in (False, True)]
    return dict(protocol=dict(stage="formal", config=config), rows=rows)


class ClusterAnalysis(unittest.TestCase):
    def test_locked_only(self):
        snap = fixture()
        snap["protocol"]["stage"] = "pilot"
        self.assertNotIn("methods", bootstrap(snap, 1))
        snap["protocol"]["stage"] = "formal"
        snap["protocol"]["config"]["modelLock"]["minWorkers"] = 7
        self.assertNotIn("methods", bootstrap(snap, 1))

    def test_missing_data(self):
        snap = fixture()
        for row in snap["rows"]:
            if row["promptShown"]:
                row["effort"] = None
        self.assertIn("Missing selected metric", bootstrap(snap, 1)["status"])

    def test_cluster_sampling(self):
        snap = fixture()
        matrix = observed_matrix(snap["rows"], snap["protocol"]["config"]["primaryMcda"])
        self.assertEqual(matrix[3], ["Observed_NotShown", .5, 3, 14.5])
        self.assertEqual(matrix[4], ["Observed_Shown", .5, 4, 12.5])
        result = bootstrap(snap, 1)
        self.assertEqual(result, bootstrap(snap, 1))
        self.assertEqual(result["workers"], 6)
        for key in ("score", "p025", "p975"):
            self.assertAlmostEqual(result["methods"]["wsm"]["Observed_Shown"][key], .7)
