ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS asset_kind text NOT NULL DEFAULT 'photo'
  CHECK (asset_kind IN ('photo', 'document', 'signature'));

CREATE TABLE IF NOT EXISTS price_catalog (
  preset integer PRIMARY KEY CHECK (preset BETWEEN 0 AND 14),
  category text NOT NULL CHECK (category IN ('inspect', 'replace', 'purchase', 'clean', 'other')),
  title_zh text NOT NULL,
  title_en text NOT NULL,
  unit text NOT NULL,
  default_unit_price numeric(12, 2) NOT NULL CHECK (default_unit_price >= 0),
  allow_worker_custom_price boolean NOT NULL DEFAULT false,
  auto_approve_max_qty numeric(12, 2) NOT NULL DEFAULT 10,
  active boolean NOT NULL DEFAULT true
);

INSERT INTO price_catalog (
  preset, category, title_zh, title_en, unit,
  default_unit_price, allow_worker_custom_price, auto_approve_max_qty, active
) VALUES
  (0,  'inspect',  '檢查室外機',             'Inspect outdoor unit',                          '部', 500.00,  false, 10, true),
  (1,  'inspect',  '檢查室內機',             'Inspect indoor unit',                           '部', 450.00,  false, 10, true),
  (2,  'replace',  '更換室內機',             'Replace indoor unit',                           '部', 3800.00, false, 10, true),
  (3,  'replace',  '更換室外機',             'Replace outdoor unit',                          '部', 4500.00, false, 10, true),
  (4,  'purchase', '購買室內機',             'Purchase indoor unit',                          '部', 3200.00, false, 10, true),
  (5,  'purchase', '購買室外機',             'Purchase outdoor unit',                         '部', 3900.00, false, 10, true),
  (6,  'clean',    '清洗室內機連塵網',       'Clean indoor unit and filter',                  '部', 550.00,  false, 10, true),
  (7,  'clean',    '清洗室內機去水喉',       'Clean indoor drain pipe',                       '條', 450.00,  false, 10, true),
  (8,  'clean',    '清洗室內機去水泵及水盤', 'Clean indoor pump and drain pan',               '部', 650.00,  false, 10, true),
  (9,  'replace',  '代購更換室內機電子板',   'Purchase and replace indoor control board',     '塊', 1800.00, false, 10, true),
  (10, 'replace',  '代購更換室外機電子板',   'Purchase and replace outdoor control board',    '塊', 2200.00, false, 10, true),
  (11, 'replace',  '更換電掣',               'Replace electrical switch',                     '個', 350.00,  false, 10, true),
  (12, 'replace',  '更換控制線',             'Replace control cable',                         '條', 400.00,  false, 10, true),
  (13, 'replace',  '更換保溫棉',             'Replace insulation',                            '項', 500.00,  false, 10, true),
  (14, 'other',    '其他',                   'Other',                                         '項', 0.00,    true,  10, true)
ON CONFLICT (preset) DO NOTHING;

CREATE TABLE IF NOT EXISTS case_signatures (
  id text PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  asset_key text NOT NULL REFERENCES assets(key),
  sha256 char(64) NOT NULL,
  signer_name text NOT NULL,
  signer_role text NOT NULL CHECK (signer_role IN ('tenant', 'owner', 'propertyStaff', 'representative')),
  coverage_mode text NOT NULL,
  agreed_reference_total numeric(12, 2),
  items_digest char(64) NOT NULL,
  signed_at timestamptz NOT NULL,
  voided_at timestamptz,
  created_by text NOT NULL REFERENCES "user"(id)
);

CREATE INDEX IF NOT EXISTS case_signatures_case_idx
  ON case_signatures(case_id, signed_at DESC);

CREATE TABLE IF NOT EXISTS case_quote_approvals (
  id text PRIMARY KEY,
  case_id text NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  case_version integer NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approved', 'adjusted')),
  approved_total numeric(12, 2) NOT NULL CHECK (approved_total >= 0),
  note text NOT NULL,
  approved_by text NOT NULL REFERENCES "user"(id),
  approved_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS case_quote_approvals_case_idx
  ON case_quote_approvals(case_id, approved_at DESC);
