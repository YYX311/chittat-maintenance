CREATE TABLE IF NOT EXISTS domain_events_outbox (
  id text PRIMARY KEY,
  schema_version integer NOT NULL DEFAULT 2,
  event_type text NOT NULL,
  case_id text REFERENCES cases(id) ON DELETE CASCADE,
  actor_user_id text REFERENCES "user"(id),
  actor_role text,
  objects jsonb NOT NULL DEFAULT '[]'::jsonb,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS domain_events_outbox_occurred_idx
  ON domain_events_outbox(occurred_at DESC, id);

CREATE INDEX IF NOT EXISTS domain_events_outbox_case_idx
  ON domain_events_outbox(case_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS domain_events_outbox_actor_occurred_idx
  ON domain_events_outbox(actor_user_id, occurred_at DESC);

CREATE OR REPLACE VIEW v_ocel2_events AS
SELECT
  id,
  event_type AS type,
  occurred_at AS time,
  case_id,
  actor_user_id,
  actor_role,
  objects,
  attributes
FROM domain_events_outbox;

CREATE OR REPLACE VIEW v_ocel2_objects AS
SELECT
  id AS object_id,
  'case'::text AS object_type,
  jsonb_build_object(
    'role', NULL,
    'source', source,
    'customerType', data->>'customerType',
    'coverage', COALESCE(data->>'coverage', 'unknown')
  ) AS attributes
FROM cases
WHERE deleted_at IS NULL
UNION ALL
SELECT
  e.user_id AS object_id,
  'staff'::text AS object_type,
  jsonb_build_object(
    'role', e.role,
    'source', NULL,
    'customerType', NULL,
    'coverage', NULL
  ) AS attributes
FROM employees e;

CREATE TABLE IF NOT EXISTS research_double_codings (
  target_id text PRIMARY KEY,
  target_kind text NOT NULL CHECK (target_kind IN ('returnItem', 'correctionTriple')),
  human_theme text NOT NULL CHECK (
    human_theme IN ('missing', 'interpretation', 'coordination', 'other', 'unknown')
  ),
  human_reason_code text NOT NULL,
  ai_theme text,
  ai_reason_code text,
  ai_evidence_quote text,
  ai_quote_verified boolean,
  coded_by text NOT NULL REFERENCES "user"(id),
  coded_at timestamptz NOT NULL DEFAULT now()
);
