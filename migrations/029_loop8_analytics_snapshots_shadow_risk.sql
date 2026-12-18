CREATE TABLE IF NOT EXISTS analytics_snapshots (
  id text PRIMARY KEY,
  range_from date NOT NULL,
  range_to date NOT NULL,
  exclude_test boolean NOT NULL,
  algo_version text NOT NULL,
  laboratory_payload jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  CHECK (range_to >= range_from),
  UNIQUE (range_from, range_to, exclude_test)
);

CREATE INDEX IF NOT EXISTS analytics_snapshots_computed_idx
  ON analytics_snapshots(computed_at DESC);

CREATE TABLE IF NOT EXISTS shadow_risk_predictions (
  id text PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  submission_round integer NOT NULL CHECK (submission_round >= 1),
  model_version text NOT NULL,
  predicted_return_prob numeric(5,4) NOT NULL CHECK (
    predicted_return_prob >= 0 AND predicted_return_prob <= 1
  ),
  top_risk_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  actual_returned boolean,
  shown_to_worker boolean NOT NULL DEFAULT false,
  predicted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shadow_risk_predictions_case_round_idx
  ON shadow_risk_predictions(case_id, submission_round, model_version);

CREATE INDEX IF NOT EXISTS shadow_risk_predictions_predicted_idx
  ON shadow_risk_predictions(predicted_at DESC);

CREATE TABLE IF NOT EXISTS analytics_refresh_jobs (
  id text PRIMARY KEY,
  range_from date NOT NULL,
  range_to date NOT NULL,
  exclude_test boolean NOT NULL,
  status text NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  dispatch_mode text NOT NULL CHECK (
    dispatch_mode IN ('webhookDispatched', 'queuedForNextBatch', 'dockerWorkerClaimed')
  ),
  requested_by text NOT NULL REFERENCES "user"(id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  CHECK (range_to >= range_from)
);

CREATE INDEX IF NOT EXISTS analytics_refresh_jobs_dedup_idx
  ON analytics_refresh_jobs(range_from, range_to, exclude_test, requested_at DESC);
