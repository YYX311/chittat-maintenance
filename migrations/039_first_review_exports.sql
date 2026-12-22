CREATE TABLE first_review_exports (
  id bigserial PRIMARY KEY,
  period_id uuid NOT NULL REFERENCES research_periods(id),
  exported_by text NOT NULL REFERENCES "user"(id),
  generated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  observations_sha256 text NOT NULL
);
ALTER TABLE first_review_exports ENABLE ROW LEVEL SECURITY;
