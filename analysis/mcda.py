"""Offline cross-check for the on-site decision engine, using only Python's standard library.

Run python -m analysis.mcda < matrices.json to score a JSON list of Decision matrices.
Both observed groups and simulated examples are descriptive, not policy recommendations.
"""
import json
import math
import random
import statistics
import sys


def score(matrix):
    """Independently compute scores from a validated Decision matrix."""
    active = [j for j, value in enumerate(matrix[2][1:], start=1) if value > 0]
    if len(active) < 2 or len(matrix) < 5:
        raise ValueError("Two active criteria and two alternatives required")
    total = sum(matrix[2][j] for j in active)
    weights = [matrix[2][j] / total for j in active]
    columns = [[row[j] for row in matrix[3:]] for j in active]
    cost = [matrix[1][j] == "cost" for j in active]
    scaled = []
    vectors = []
    for col, weight, minimize in zip(columns, weights, cost):
        low, high = min(col), max(col)
        if high == low:
            scaled.append([1.0] * len(col))
        elif minimize:
            scaled.append([(high - x) / (high - low) for x in col])
        else:
            scaled.append([(x - low) / (high - low) for x in col])
        vectors.append([weight * x / (math.hypot(*col) or 1) for x in col])

    ideal = [(min if minimize else max)(col) for col, minimize in zip(vectors, cost)]
    worst = [(max if minimize else min)(col) for col, minimize in zip(vectors, cost)]
    result = {k: [] for k in ("wsm", "topsis", "cp1", "cp2", "cpInf")}
    for row, vector in zip(zip(*scaled), zip(*vectors)):
        regret = [w * (1 - x) for w, x in zip(weights, row)]
        result["wsm"].append(math.fsum(w * x for w, x in zip(weights, row)))
        result["cp1"].append(math.fsum(regret))
        result["cp2"].append(math.hypot(*regret))
        result["cpInf"].append(max(regret))
        best_distance = math.dist(ideal, vector)
        worst_distance = math.dist(worst, vector)
        distance = best_distance + worst_distance
        result["topsis"].append(worst_distance / distance if distance else 0.5)
    return result


METRICS = {
    "ReturnRate": "returned", "PassRate": "returned",
    "MentalEffort": "effort", "ActiveTime": "activeMs", "Fatigue": "fatigue",
    "Corrections": "fieldsCorrected", "ReviewMinutes": "reviewMinutes",
    "ValidationBlocks": "validationBlocks",
}


def observed_matrix(rows, profile):
    """Rebuild the two descriptive group aggregates for each resample."""
    options = [(name, w) for name, w in zip(profile["criteria"], profile["weights"], strict=True)
               if w > 0]
    names = [name for name, _ in options]
    if (len(set(names)) != len(options) or {"ReturnRate", "PassRate"} <= set(names)
            or any(not math.isfinite(w) or w < 0 for w in profile["weights"])):
        raise ValueError("Invalid locked criteria or weights")
    matrix = [
        ["Criterion", *names],
        ["Direction", *["benefit" if name == "PassRate" else "cost" for name in names]],
        ["Weight", *[w for _, w in options]],
    ]
    for shown, label in enumerate(("Observed_NotShown", "Observed_Shown")):
        group = [r for r in rows if r["promptShown"] == shown]
        line = [label]
        for name in names:
            key = METRICS[name]
            values = [r[key] for r in group if r.get(key) is not None]
            if not values:
                raise ValueError("Missing selected metric in a group: " + name)
            if name in ("PassRate", "ReturnRate"):
                rate = statistics.fmean(values)
                line.append(1 - rate if name == "PassRate" else rate)
            else:
                line.append(statistics.median(values))
        matrix.append(line)
    return matrix


def bootstrap(snapshot, seed):
    """Resample whole worker clusters with replacement. Keep observation groups descriptive."""
    protocol = snapshot["protocol"]
    config = protocol.get("config", {})
    limits = config.get("modelLock")
    profile = config.get("primaryMcda")
    if protocol["stage"] != "formal" or not limits or not profile:
        return {"status": "Formal sample limits and primary profile required"}
    clusters = {}
    counts = [[0, 0], [0, 0]]
    for r in snapshot["rows"]:
        if r["eligible"] and r["promptShown"] is not None:
            if r.get("workerCluster") is None:
                return {"status": "Unknown worker cluster"}
            clusters.setdefault(r["workerCluster"], []).append(r)
            counts[int(r["promptShown"])][r["returned"]] += 1
    if (len(clusters) < limits["minWorkers"] or sum(map(sum, counts)) < limits["minOrders"]
            or min(map(min, counts)) < limits["minCell"]):
        return {"status": "Insufficient workers, orders or outcomes"}
    pool = list(clusters.values())
    rng = random.Random(seed)

    def evaluate(draw):
        rows = [r for cluster in draw for r in cluster]
        return score(observed_matrix(rows, profile))

    # Never silently drop a draw with missing metrics or an empty group.
    try:
        baseline = evaluate(pool)
        draws = [evaluate(rng.choices(pool, k=len(pool))) for _ in range(limits["replicates"])]
    except ValueError as exc:
        return {"status": "Bootstrap unavailable: " + str(exc)}
    report = {}
    for method, point in baseline.items():
        report[method] = {}
        for j, name in enumerate(("Observed_NotShown", "Observed_Shown")):
            values = [draw[method][j] for draw in draws]
            q = statistics.quantiles(values, n=40, method="inclusive")
            report[method][name] = dict(score=point[j], p025=q[0], p975=q[-1])
    return dict(status="Descriptive worker-cluster bootstrap only", seed=seed, workers=len(pool),
                replicates=len(draws), profile=profile, methods=report)


if __name__ == "__main__":
    json.dump([score(matrix) for matrix in json.load(sys.stdin)], sys.stdout, allow_nan=False)
