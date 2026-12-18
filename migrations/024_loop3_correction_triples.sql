CREATE TABLE IF NOT EXISTS case_correction_triples (
  id text PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  service_revision integer NOT NULL CHECK (service_revision >= 0),
  confirmation_revision integer NOT NULL CHECK (confirmation_revision >= 0),
  field_key text NOT NULL,
  item_id text,
  worker_original_value jsonb NOT NULL,
  office_final_value jsonb NOT NULL,
  reason_code text NOT NULL CHECK (reason_code IN (
    'typoCleanup',
    'inferredFromPhoto',
    'customerMasterAligned',
    'unitQuantityNormalized',
    'wordingRefined',
    'other'
  )),
  case_context jsonb NOT NULL,
  photo_asset_keys text[] NOT NULL DEFAULT '{}',
  worker_user_id text NOT NULL REFERENCES "user"(id),
  office_user_id text NOT NULL REFERENCES "user"(id),
  corrected_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS case_correction_triples_case_idx
  ON case_correction_triples(case_id, corrected_at DESC);
