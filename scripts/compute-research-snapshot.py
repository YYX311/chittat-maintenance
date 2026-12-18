#!/usr/bin/env python3
"""
Compute exploratory Beta–Binomial contrasts and publish research snapshots.

The queue consumer locks each request through snapshot publication. The supplied
LightGBM prototype remains offline until an independent validation set exists.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import sys
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

ALGO_VERSION = "beta-binomial-exploratory-v1"
SHADOW_MODEL_VERSION = "lgbm-shadow-0.1.0"
PROMOTION_MIN_CASES = 200
PROMOTION_MAX_BRIER = 0.20
PROMOTION_MIN_AUC = 0.70
HONG_KONG = timezone(timedelta(hours=8))

FEATURE_LABELS: dict[str, str] = {
    "missingModelWithReplacePreset": "更換類項目未填寫設備型號",
    "lowPhotoCount": "現場佐證相片不足",
    "isLateShift": "晚班時段（16:00 後）提交",
    "highFrictionZScore": "表單填寫操作摩擦偏高",
    "highDailySequence": "當日連續工單序號偏高",
}


def ensure_verify_full_dsn(dsn: str, allow_insecure_local: bool = False) -> str:
    """Enforce sslmode=verify-full on DATABASE_URL unless explicitly local."""
    parsed = urlparse(dsn)
    query = dict(parse_qsl(parsed.query, keep_blank_values=True))
    host = (parsed.hostname or "").lower()
    is_local = host in ("localhost", "127.0.0.1", "::1")
    query["sslmode"] = "disable" if allow_insecure_local and is_local else "verify-full"
    return urlunparse(parsed._replace(query=urlencode(query)))


def is_test_case(service_no: str | None, data: dict[str, Any] | None) -> bool:
    s_no = (service_no or "").strip()
    if re.match(r"^TEST", s_no, flags=re.IGNORECASE):
        return True
    if not isinstance(data, dict):
        return False
    if data.get("isTest") in (True, "true"):
        return True
    if re.search(r"\[TEST\]", str(data.get("customer") or ""), flags=re.IGNORECASE):
        return True
    if re.search(r"\[TEST\]", str(data.get("notes") or ""), flags=re.IGNORECASE):
        return True
    return False


def enforce_cold_start_gate(
    evaluated_case_count: int,
    auc_roc: float | None,
    brier_score: float | None,
    requested_mode: str = "shadowOnly",
) -> tuple[str, bool]:
    """Hard-locked cold-start gate preventing premature MRT promotion."""
    passes = (
        evaluated_case_count >= PROMOTION_MIN_CASES
        and brier_score is not None
        and brier_score <= PROMOTION_MAX_BRIER
        and auc_roc is not None
        and auc_roc >= PROMOTION_MIN_AUC
    )
    if not passes:
        return ("shadowOnly", False)
    mode = "mrtArm" if requested_mode == "mrtArm" else "shadowOnly"
    return (mode, True)


def classify_evidence_level(n: int, prob: float | None) -> str:
    if n < 10 or prob is None:
        return "insufficient"
    if n >= 100 and prob >= 0.95:
        return "strong"
    if n >= 30 and prob >= 0.85:
        return "moderate"
    return "preliminary"


def beta_diff_posterior(
    k_treat: int,
    n_treat: int,
    k_ctrl: int,
    n_ctrl: int,
    draws: int = 2000,
    seed: int = 42,
) -> tuple[float | None, float | None, float | None, float | None]:
    """
    Posterior difference P(return | treat) - P(return | ctrl) using weakly
    informative Beta(1, 1) priors. Negative effect means lower return rate.
    """
    if n_treat < 2 or n_ctrl < 2:
        return (None, None, None, None)

    rng = random.Random(seed)
    diffs: list[float] = []
    for _ in range(draws):
        p_t = rng.betavariate(1.0 + k_treat, 1.0 + max(0, n_treat - k_treat))
        p_c = rng.betavariate(1.0 + k_ctrl, 1.0 + max(0, n_ctrl - k_ctrl))
        diffs.append(p_t - p_c)

    diffs.sort()
    mean_eff = round(sum(diffs) / len(diffs), 4)
    lo = round(diffs[int(0.025 * len(diffs))], 4)
    hi = round(diffs[int(0.975 * len(diffs))], 4)
    # Probability that treatment reduces return rate (diff < 0)
    prob_reduce = round(sum(1 for d in diffs if d < 0) / len(diffs), 4)
    return (mean_eff, lo, hi, prob_reduce)


def compute_brier_and_auc(
    y_true: list[int], y_prob: list[float]
) -> tuple[float | None, float | None]:
    n = len(y_true)
    if n < 2:
        return (None, None)

    brier = round(sum((p - y) ** 2 for y, p in zip(y_true, y_prob)) / n, 4)

    positives = [p for y, p in zip(y_true, y_prob) if y == 1]
    negatives = [p for y, p in zip(y_true, y_prob) if y == 0]
    if not positives or not negatives:
        return (None, brier)

    concordant = 0.0
    for pos in positives:
        for neg in negatives:
            if pos > neg:
                concordant += 1.0
            elif pos == neg:
                concordant += 0.5
    auc = round(concordant / (len(positives) * len(negatives)), 4)
    return (auc, brier)


def compute_calibration_bins(
    y_true: list[int], y_prob: list[float], n_bins: int = 5
) -> list[dict[str, Any]]:
    if not y_true:
        return []
    bins: list[list[tuple[int, float]]] = [[] for _ in range(n_bins)]
    for y, p in zip(y_true, y_prob):
        idx = min(n_bins - 1, max(0, int(p * n_bins)))
        bins[idx].append((y, p))

    result: list[dict[str, Any]] = []
    for i, bucket in enumerate(bins, start=1):
        if not bucket:
            continue
        cnt = len(bucket)
        mean_pred = round(sum(p for _, p in bucket) / cnt, 4)
        obs_rate = round(sum(y for y, _ in bucket) / cnt, 4)
        result.append(
            {
                "binIndex": i,
                "meanPredictedProb": mean_pred,
                "observedReturnRate": obs_rate,
                "count": cnt,
            }
        )
    return result


def extract_features(ep: dict[str, Any]) -> dict[str, float]:
    data = ep.get("case_data") or {}
    items = data.get("items") if isinstance(data.get("items"), list) else []
    missing_model_replace = 0.0
    for item in items:
        if isinstance(item, dict):
            preset = item.get("preset")
            model = str(item.get("model") or "").strip()
            if preset in (2, 3, 4) and not model:
                missing_model_replace = 1.0
                break
    photos = data.get("photos") if isinstance(data.get("photos"), list) else []
    low_photo = 1.0 if len(photos) < 2 else 0.0
    is_late = 1.0 if ep.get("is_late_shift") else 0.0
    high_friction = 1.0 if float(ep.get("friction_raw") or 0) >= 3 else 0.0
    high_seq = 1.0 if int(ep.get("daily_sequence") or 1) >= 4 else 0.0
    return {
        "missingModelWithReplacePreset": missing_model_replace,
        "lowPhotoCount": low_photo,
        "isLateShift": is_late,
        "highFrictionZScore": high_friction,
        "highDailySequence": high_seq,
    }


def run_shadow_model(
    episodes: list[dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """
    Runs LightGBM + TreeSHAP when installed and sufficient labeled data exist,
    or falls back to a calibrated empirical risk scorer in shadow mode.
    """
    evaluated = [ep for ep in episodes if ep.get("returned") is not None]
    n_eval = len(evaluated)

    feature_names = list(FEATURE_LABELS.keys())
    x_rows = [extract_features(ep) for ep in evaluated]
    y_true = [1 if ep["returned"] else 0 for ep in evaluated]

    base_rate = (sum(y_true) / n_eval) if n_eval > 0 else 0.15
    y_prob: list[float] = []
    shap_totals = {f: 0.0 for f in feature_names}
    predictions_to_store: list[dict[str, Any]] = []

    used_lgbm = False
    if n_eval >= 40 and sum(y_true) >= 5 and sum(y_true) <= n_eval - 5:
        try:
            import lightgbm as lgb  # type: ignore
            import numpy as np  # type: ignore
            import shap  # type: ignore

            X = np.array([[row[f] for f in feature_names] for row in x_rows], dtype=float)
            y = np.array(y_true, dtype=int)
            model = lgb.LGBMClassifier(
                n_estimators=40,
                max_depth=3,
                learning_rate=0.05,
                random_state=42,
                verbose=-1,
            )
            model.fit(X, y)
            probs = model.predict_proba(X)[:, 1]
            y_prob = [round(float(p), 4) for p in probs]

            explainer = shap.TreeExplainer(model)
            sv = explainer.shap_values(X)
            if isinstance(sv, list):
                sv = sv[1]
            for i, ep in enumerate(evaluated):
                contribs = sorted(
                    [
                        (feature_names[j], abs(float(sv[i][j])))
                        for j in range(len(feature_names))
                    ],
                    key=lambda t: t[1],
                    reverse=True,
                )
                for fname, val in contribs:
                    shap_totals[fname] += val
                predictions_to_store.append(
                    {
                        "case_id": ep["case_id"],
                        "submission_round": ep["submission_round"],
                        "predicted_return_prob": y_prob[i],
                        "top_risk_fields": [
                            {"featureName": f, "shapAbs": round(v, 4)}
                            for f, v in contribs[:3]
                        ],
                        "actual_returned": bool(ep["returned"]),
                    }
                )
            used_lgbm = True
        except Exception:
            used_lgbm = False

    if not used_lgbm:
        # Calibrated empirical fallback
        weights = {
            "missingModelWithReplacePreset": 0.45,
            "lowPhotoCount": 0.30,
            "isLateShift": 0.20,
            "highFrictionZScore": 0.25,
            "highDailySequence": 0.15,
        }
        base_logit = math.log(max(0.01, min(0.99, base_rate)) / (1.0 - max(0.01, min(0.99, base_rate))))
        for row, ep in zip(x_rows, evaluated):
            logit = base_logit + sum(weights[f] * row[f] for f in feature_names)
            prob = round(1.0 / (1.0 + math.exp(-logit)), 4)
            y_prob.append(prob)
            contribs = sorted(
                [(f, round(weights[f] * row[f], 4)) for f in feature_names],
                key=lambda t: t[1],
                reverse=True,
            )
            for fname, val in contribs:
                shap_totals[fname] += val
            predictions_to_store.append(
                {
                    "case_id": ep["case_id"],
                    "submission_round": ep["submission_round"],
                    "predicted_return_prob": prob,
                    "top_risk_fields": [
                        {"featureName": f, "shapAbs": v} for f, v in contribs[:3] if v > 0
                    ],
                    "actual_returned": bool(ep["returned"]),
                }
            )

    auc_roc, brier_score = compute_brier_and_auc(y_true, y_prob)
    deployment_mode, ready_for_mrt = enforce_cold_start_gate(
        n_eval, auc_roc, brier_score, requested_mode="shadowOnly"
    )
    calibration_bins = compute_calibration_bins(y_true, y_prob) if n_eval >= 20 else []
    top_shap_features = sorted(
        [
            {
                "featureName": f,
                "plainLabel": FEATURE_LABELS[f],
                "meanAbsShap": round(shap_totals[f] / max(1, n_eval), 4),
            }
            for f in feature_names
            if shap_totals[f] > 0
        ],
        key=lambda item: item["meanAbsShap"],
        reverse=True,
    )

    shadow_payload = {
        "deploymentMode": deployment_mode,
        "modelVersion": SHADOW_MODEL_VERSION,
        "evaluatedCaseCount": n_eval,
        "promotionThresholdCases": PROMOTION_MIN_CASES,
        "aucRoc": auc_roc,
        "brierScore": brier_score,
        "readyForMrtPromotion": ready_for_mrt,
        "calibrationBins": calibration_bins,
        "topShapFeatures": top_shap_features,
    }
    return shadow_payload, predictions_to_store


def build_laboratory_payload(
    episodes: list[dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    # A submission awaiting review has an unknown outcome, not a pass.
    observed = [episode for episode in episodes if episode["returned"] is not None]
    n_total = len(episodes)

    # H1: high friction vs low friction
    friction_observed = [e for e in observed if e.get("friction_raw") is not None]
    high_f = [e for e in friction_observed if e["friction_raw"] >= 2]
    low_f = [e for e in friction_observed if e["friction_raw"] < 2]
    h1_mean, h1_lo, h1_hi, h1_prob = beta_diff_posterior(
        sum(1 for e in high_f if e["returned"]),
        len(high_f),
        sum(1 for e in low_f if e["returned"]),
        len(low_f),
        seed=101,
    )
    h1_dir_prob = round(1.0 - h1_prob, 4) if h1_prob is not None else None

    # H2: survey effort/fatigue sample progress
    surveyed = [e for e in observed if e.get("effort_rating") is not None]
    h2_high = [e for e in surveyed if (e.get("effort_rating") or 0) >= 6]
    h2_low = [e for e in surveyed if (e.get("effort_rating") or 0) < 6]
    h2_mean, h2_lo, h2_hi, h2_prob = beta_diff_posterior(
        sum(1 for e in h2_high if e["returned"]),
        len(h2_high),
        sum(1 for e in h2_low if e["returned"]),
        len(h2_low),
        seed=202,
    )
    h2_dir_prob = round(1.0 - h2_prob, 4) if h2_prob is not None else None

    # H3: late shift (>= 16:00 HKT) vs regular shift
    late = [e for e in observed if e.get("is_late_shift")]
    early = [e for e in observed if not e.get("is_late_shift")]
    h3_mean, h3_lo, h3_hi, h3_prob = beta_diff_posterior(
        sum(1 for e in late if e["returned"]),
        len(late),
        sum(1 for e in early if e["returned"]),
        len(early),
        seed=303,
    )
    h3_dir_prob = round(1.0 - h3_prob, 4) if h3_prob is not None else None

    # H4: MRT checkCard vs control
    ctrl = [e for e in observed if e.get("mrt_arm") == "control"]
    chk = [e for e in observed if e.get("mrt_arm") == "check"]
    h4_mean, h4_lo, h4_hi, h4_prob = beta_diff_posterior(
        sum(1 for e in chk if e["returned"]),
        len(chk),
        sum(1 for e in ctrl if e["returned"]),
        len(ctrl),
        seed=404,
    )

    hypotheses = [
        {
            "hypothesisCode": "H1",
            "title": "操作摩擦與退回補交機率的關聯",
            "currentSampleSize": len(friction_observed),
            "targetSampleSize": 120,
            "evidenceLevel": classify_evidence_level(len(friction_observed), h1_dir_prob),
            "plainSummary": f"共 {n_total} 筆提交，其中 {len(friction_observed)} 筆有操作記錄及覆核結果。使用兩組探索性比較。",
            "posteriorMeanEffect": h1_mean,
            "hdi95Lower": h1_lo,
            "hdi95Upper": h1_hi,
            "posteriorDirectionProb": h1_dir_prob,
        },
        {
            "hypothesisCode": "H2",
            "title": "主觀填寫負荷與退回率的探索性關聯",
            "currentSampleSize": len(surveyed),
            "targetSampleSize": 100,
            "evidenceLevel": classify_evidence_level(len(surveyed), h2_dir_prob),
            "plainSummary": f"{len(surveyed)}/100 筆有填寫負荷評分及覆核結果。按評分分組比較退回率。",
            "posteriorMeanEffect": h2_mean,
            "hdi95Lower": h2_lo,
            "hdi95Upper": h2_hi,
            "posteriorDirectionProb": h2_dir_prob,
        },
        {
            "hypothesisCode": "H3",
            "title": "不同提交時段的退回率比較",
            "currentSampleSize": len(observed),
            "targetSampleSize": 120,
            "evidenceLevel": classify_evidence_level(len(observed), h3_dir_prob),
            "plainSummary": f"{len(observed)}/120 筆提交已有覆核結果。按香港時間 16:00 前後分組。",
            "posteriorMeanEffect": h3_mean,
            "hdi95Lower": h3_lo,
            "hdi95Upper": h3_hi,
            "posteriorDirectionProb": h3_dir_prob,
        },
        {
            "hypothesisCode": "H4",
            "title": "提交前核對卡對退回率的影響",
            "currentSampleSize": len(ctrl) + len(chk),
            "targetSampleSize": 120,
            "evidenceLevel": classify_evidence_level(len(ctrl) + len(chk), h4_prob),
            "plainSummary": (
                f"已有 {len(ctrl) + len(chk)}/120 筆隨機分組樣本"
                + (
                    f"：核對卡退回率效應估計 {round(h4_mean * 100, 1)}%（有效後驗概率 {round(h4_prob * 100, 1)}%）。"
                    if h4_mean is not None and h4_prob is not None
                    else "，仍需繼續累積樣本。"
                )
            ),
            "posteriorMeanEffect": h4_mean,
            "hdi95Lower": h4_lo,
            "hdi95Upper": h4_hi,
            "posteriorDirectionProb": h4_prob,
        },
    ]

    mrt_summary = {
        "controlCount": len(ctrl),
        "controlReturnRate": (
            round(sum(1 for e in ctrl if e["returned"]) / len(ctrl), 4)
            if ctrl
            else None
        ),
        "checkCardCount": len(chk),
        "checkCardReturnRate": (
            round(sum(1 for e in chk if e["returned"]) / len(chk), 4)
            if chk
            else None
        ),
    }

    # The supplied model fits and scores the same sample. Preserve review progress
    # without publishing calibration or promotion metrics until a holdout exists.
    shadow_model = {
        "deploymentMode": "shadowOnly",
        "modelVersion": "pending-independent-validation",
        "evaluatedCaseCount": len({e["case_id"] for e in observed}),
        "promotionThresholdCases": PROMOTION_MIN_CASES,
        "aucRoc": None,
        "brierScore": None,
        "readyForMrtPromotion": False,
        "calibrationBins": [],
        "topShapFeatures": [],
    }

    return (
        {
            "hypotheses": hypotheses,
            "mrtSummary": mrt_summary,
            "shadowRiskModel": shadow_model,
        },
        [],
    )


def compute_snapshot(conn, range_from: date, range_to: date, exclude_test: bool, dry_run: bool) -> None:
    # Read only facts used for analysis. Customer and notes are evaluated inside SQL
    # for the existing test marker and are never returned to the batch process.
    range_start = datetime.combine(range_from, datetime.min.time(), tzinfo=timezone.utc)
    range_end = datetime.combine(range_to + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
    rows = conn.execute(
        """
        SELECT cv.case_id, cv.revision, cv.created_at,
               CASE WHEN returned.found IS TRUE OR review.action = 'return' THEN true
                    WHEN review.action = 'confirm' THEN false
                    ELSE null END AS returned,
               telemetry.friction_count,
               telemetry.effort_rating,
               telemetry.arm
        FROM case_versions cv
        JOIN cases c ON c.id = cv.case_id
        LEFT JOIN case_versions previous
          ON previous.case_id = cv.case_id AND previous.kind = 'service'
          AND previous.revision = cv.revision - 1
        LEFT JOIN case_versions following
          ON following.case_id = cv.case_id AND following.kind = 'service'
          AND following.revision = cv.revision + 1
        LEFT JOIN LATERAL (
          SELECT true AS found FROM case_feedback_items f
          WHERE f.case_id = cv.case_id AND f.submission_round = cv.revision + 1
          LIMIT 1
        ) returned ON true
        LEFT JOIN LATERAL (
          SELECT a.action FROM audit_events a
          WHERE a.case_id = cv.case_id AND a.action IN ('confirm', 'return')
            AND a.created_at >= cv.created_at
            AND (following.created_at IS NULL OR a.created_at < following.created_at)
          ORDER BY a.created_at, a.id
          LIMIT 1
        ) review ON true
        LEFT JOIN LATERAL (
          SELECT
            CASE WHEN COUNT(*) FILTER (
              WHERE e.event_type LIKE 'telemetry.form.%%' OR e.event_type LIKE 'telemetry.net.%%'
            ) > 0 THEN COUNT(*) FILTER (WHERE e.event_type IN (
              'telemetry.form.validationBlock', 'telemetry.form.fieldRefill',
              'telemetry.net.offline', 'telemetry.net.slowRequest', 'telemetry.net.apiError'
            )) END AS friction_count,
            (ARRAY_AGG((e.attributes->>'ratingValue')::int ORDER BY e.occurred_at, e.id)
              FILTER (WHERE e.event_type = 'telemetry.survey.effort'
                AND e.attributes->>'ratingValue' ~ '^[1-9]$'))[1] AS effort_rating,
            (ARRAY_AGG(e.attributes->>'stepKey' ORDER BY e.occurred_at DESC, e.id DESC)
              FILTER (WHERE e.event_type = 'telemetry.check.assigned'
                AND e.attributes->>'stepKey' IN ('control', 'check')))[1] AS arm
          FROM domain_events_outbox e
          WHERE e.case_id = cv.case_id AND e.actor_role = 'worker'
            AND e.event_type LIKE 'telemetry.%%'
            AND (
              ((e.event_type LIKE 'telemetry.form.%%' OR e.event_type LIKE 'telemetry.net.%%'
                OR e.event_type = 'telemetry.check.assigned')
                AND (previous.created_at IS NULL OR e.occurred_at > previous.created_at)
                AND e.occurred_at <= cv.created_at)
              OR (e.event_type = 'telemetry.survey.effort'
                AND e.occurred_at >= cv.created_at
                AND (following.created_at IS NULL OR e.occurred_at < following.created_at))
            )
        ) telemetry ON true
        WHERE cv.kind = 'service' AND c.deleted_at IS NULL
          AND cv.created_at >= %s AND cv.created_at < %s
          AND (NOT %s OR NOT (
            coalesce(trim(c.service_no), '') ~* '^TEST'
            OR coalesce(c.data->>'isTest', '') = 'true'
            OR coalesce(c.data->>'customer', '') ILIKE '%%[TEST]%%'
            OR coalesce(c.data->>'notes', '') ILIKE '%%[TEST]%%'
          ))
        ORDER BY cv.created_at, cv.id
        """,
        (range_start, range_end, exclude_test),
    ).fetchall()
    episodes = [
        {
            "case_id": case_id,
            "submission_round": revision + 1,
            "returned": returned,
            "friction_raw": friction_count,
            "effort_rating": effort_rating,
            "mrt_arm": arm,
            "is_late_shift": submitted.astimezone(timezone(timedelta(hours=8))).hour >= 16,
        }
        for case_id, revision, submitted, returned, friction_count, effort_rating, arm in rows
    ]
    payload, _ = build_laboratory_payload(episodes)
    if dry_run:
        print(json.dumps(payload, ensure_ascii=True))
        return

    conn.execute(
        """
        INSERT INTO analytics_snapshots (
          id, range_from, range_to, exclude_test, algo_version, laboratory_payload, computed_at
        )
        VALUES (%s, %s, %s, %s, %s, %s::jsonb, clock_timestamp())
        ON CONFLICT (range_from, range_to, exclude_test)
        DO UPDATE SET algo_version = EXCLUDED.algo_version,
                      laboratory_payload = EXCLUDED.laboratory_payload,
                      computed_at = EXCLUDED.computed_at
        """,
        (str(uuid.uuid4()), range_from, range_to, exclude_test, ALGO_VERSION, json.dumps(payload)),
    )
    print(f"Snapshot saved for {range_from} to {range_to} ({len(episodes)} submissions).")


def lock_snapshot_period(conn, range_from: date, range_to: date, exclude_test: bool) -> bool:
    key = f"research-snapshot:{range_from}:{range_to}:{int(exclude_test)}"
    return conn.execute("SELECT pg_try_advisory_xact_lock(hashtextextended(%s, 0))", (key,)).fetchone()[0]


def snapshot_error_code(error: Exception) -> str:
    sqlstate = getattr(error, "sqlstate", None)
    if isinstance(sqlstate, str) and re.fullmatch(r"[A-Z0-9]{5}", sqlstate):
        return f"database:{sqlstate}"
    return "snapshot-computation-failed"


def process_job(conn, job_id: str | None) -> str | None:
    with conn.transaction():
        job = conn.execute(
            """
            SELECT id, range_from, range_to, exclude_test
            FROM analytics_refresh_jobs
            WHERE status = 'queued' AND (%s::text IS NULL OR id = %s)
            ORDER BY requested_at, id
            LIMIT 1 FOR UPDATE SKIP LOCKED
            """,
            (job_id, job_id),
        ).fetchone()
        if job is None:
            return None
        current_id, range_from, range_to, exclude_test = job
        if not lock_snapshot_period(conn, range_from, range_to, exclude_test):
            return "busy"
        try:
            with conn.transaction():
                compute_snapshot(conn, range_from, range_to, exclude_test, dry_run=False)
        except Exception as error:
            conn.execute(
                "UPDATE analytics_refresh_jobs SET status = 'failed', error = %s WHERE id = %s",
                (snapshot_error_code(error), current_id),
            )
            # Never log query data, DSNs or credential-bearing exception messages.
            print(f"Snapshot job failed ({type(error).__name__}, SQLSTATE {getattr(error, 'sqlstate', None)}).", file=sys.stderr)
            return "failed"
        conn.execute("UPDATE analytics_refresh_jobs SET status = 'completed', error = NULL WHERE id = %s", (current_id,))
        return "completed"


def main() -> int:
    parser = argparse.ArgumentParser(description="Compute or process queued research snapshots.")
    parser.add_argument("--from", dest="range_from", type=date.fromisoformat)
    parser.add_argument("--to", dest="range_to", type=date.fromisoformat)
    parser.add_argument("--exclude-test", choices=["0", "1"], default="1")
    parser.add_argument("--job-id", help="Process this already queued job using its stored date range.")
    parser.add_argument("--drain", action="store_true", help="Process up to --max-jobs queued jobs, then exit.")
    parser.add_argument("--weekly", action="store_true", help="Save the workbench's default 30-day snapshot using today's Hong Kong date.")
    parser.add_argument("--max-jobs", type=int, default=10)
    parser.add_argument("--allow-insecure-local", action="store_true")
    parser.add_argument("--dry-run", action="store_true", help="Print an aggregate snapshot for a date range without saving it.")
    args = parser.parse_args()

    if sum((args.drain, args.job_id is not None, args.weekly)) > 1:
        parser.error("Choose only one of --drain, --job-id and --weekly.")
    queue_mode = args.drain or args.job_id is not None
    if queue_mode:
        if args.range_from or args.range_to or args.dry_run:
            parser.error("Queue mode uses stored date ranges and cannot be dry-run.")
    elif args.weekly:
        if args.range_from or args.range_to:
            parser.error("--weekly determines its own date range.")
        args.range_to = datetime.now(HONG_KONG).date()
        args.range_from = args.range_to - timedelta(days=29)
    elif not args.range_from or not args.range_to or not 0 <= (args.range_to - args.range_from).days < 366:
        parser.error("Supply --from and --to for an inclusive period of 1–366 days.")
    if not 1 <= args.max_jobs <= 100:
        parser.error("--max-jobs must be between 1 and 100.")

    dsn = os.environ.get("DATABASE_URL", "").strip()
    if not dsn:
        parser.error("DATABASE_URL environment variable is required.")
    try:
        import psycopg
    except ImportError:
        print("Install psycopg using scripts/requirements-research.txt.", file=sys.stderr)
        return 2

    safe_dsn = ensure_verify_full_dsn(dsn, allow_insecure_local=args.allow_insecure_local)
    try:
        with psycopg.connect(safe_dsn, connect_timeout=10, autocommit=True) as conn:
            conn.execute("SET statement_timeout TO '45s'")
            conn.execute("SET lock_timeout TO '5s'")
            if not queue_mode:
                with conn.transaction():
                    exclude_test = args.exclude_test == "1"
                    if not args.dry_run and not lock_snapshot_period(conn, args.range_from, args.range_to, exclude_test):
                        print("Another process is computing this snapshot period.", file=sys.stderr)
                        return 1
                    compute_snapshot(conn, args.range_from, args.range_to, exclude_test, args.dry_run)
                return 0

            processed = []
            for _ in range(1 if args.job_id else args.max_jobs):
                result = process_job(conn, args.job_id)
                if result is None or result == "busy":
                    break
                processed.append(result)
            print(f"Snapshot jobs completed: {processed.count('completed')}. Failed: {processed.count('failed')}.")
            if args.job_id and not processed:
                print("This job is not queued or is being processed elsewhere.", file=sys.stderr)
                return 1
            return int("failed" in processed)
    except psycopg.Error as error:
        print(f"Database operation failed ({type(error).__name__}, SQLSTATE {error.sqlstate}).", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
