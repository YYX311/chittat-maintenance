ALTER TABLE research_double_codings ADD COLUMN IF NOT EXISTS ai_provenance text
  CHECK (ai_provenance IN ('workers-ai', 'baseline'));

-- This table holds the independent AI side until a human has submitted.
CREATE TABLE IF NOT EXISTS research_ai_coding_results (
  target_id text PRIMARY KEY,
  target_kind text NOT NULL CHECK (target_kind IN ('returnItem', 'correctionTriple')),
  ai_theme text NOT NULL CHECK (ai_theme IN ('missing', 'interpretation', 'coordination', 'other', 'unknown')),
  ai_reason_code text NOT NULL,
  ai_evidence_quote text NOT NULL,
  ai_provenance text NOT NULL CHECK (ai_provenance IN ('workers-ai', 'baseline')),
  coded_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE research_ai_coding_results ENABLE ROW LEVEL SECURITY;
