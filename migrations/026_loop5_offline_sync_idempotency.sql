CREATE TABLE IF NOT EXISTS idempotency_records (
  operation_id text PRIMARY KEY,
  actor_user_id text NOT NULL REFERENCES "user"(id),
  endpoint text NOT NULL,
  request_hash char(64) NOT NULL,
  response_payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idempotency_records_actor_created_idx
  ON idempotency_records(actor_user_id, created_at DESC);

ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS original_byte_size integer,
  ADD COLUMN IF NOT EXISTS captured_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS assets_case_sha256_kind_uidx
  ON assets(case_id, sha256, asset_kind);
