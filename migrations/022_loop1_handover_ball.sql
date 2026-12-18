ALTER TABLE cases ADD COLUMN IF NOT EXISTS stage_entered_at timestamptz NOT NULL DEFAULT now();

UPDATE cases SET stage_entered_at = COALESCE(updated_at, created_at, now());

CREATE INDEX IF NOT EXISTS cases_active_status_stage_idx ON cases(status, stage_entered_at) WHERE deleted_at IS NULL;
