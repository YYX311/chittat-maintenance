CREATE TABLE IF NOT EXISTS case_feedback_items (
  id text PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  submission_round integer NOT NULL CHECK (submission_round >= 1),
  field_key text NOT NULL,
  item_id text,
  photo_id text,
  reason_code text NOT NULL,
  instruction text NOT NULL,
  created_by text NOT NULL REFERENCES "user"(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  addressed boolean NOT NULL DEFAULT false,
  worker_reply text NOT NULL DEFAULT '',
  resolved boolean NOT NULL DEFAULT false,
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS case_feedback_items_case_resolved_idx
  ON case_feedback_items(case_id, resolved, created_at);
