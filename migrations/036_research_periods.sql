CREATE TABLE research_periods (
  id uuid PRIMARY KEY,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 60),
  started_at timestamptz NOT NULL UNIQUE DEFAULT date_trunc('milliseconds', clock_timestamp()),
  created_by text NOT NULL REFERENCES "user"(id)
);
