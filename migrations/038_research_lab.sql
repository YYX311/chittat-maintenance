CREATE TABLE research_lab_protocols (
 id uuid primary key, project text not null default 'first-review', version int unique not null,
 config jsonb not null, reason text not null, stage text not null default 'draft'
 check(stage in ('draft','simulation','pilot','formal','locked','archive')),
 created_at timestamptz not null default clock_timestamp(), started_at timestamptz,
 history jsonb not null default '[]'
);
CREATE TABLE research_lab_participation (
 protocol uuid references research_lab_protocols, actor text references employees(user_id),
 scope text not null, notice text not null, joined_at timestamptz default clock_timestamp() not null,
 left_at timestamptz, primary key(protocol,actor,scope,joined_at)
);
CREATE UNIQUE INDEX lab_member ON research_lab_participation(protocol,actor,scope) WHERE left_at is null;
CREATE TABLE research_lab_decisions (
 id uuid primary key, protocol uuid not null references research_lab_protocols, scope text not null,
 case_id text not null references cases on delete cascade, actor text not null references employees(user_id),
 at timestamptz not null, seq int not null, flags int not null, items int not null,
 triggered boolean not null, threshold int not null, rule text not null, point text not null,
 unique(protocol,scope,case_id,actor,point)
);
CREATE INDEX lab_nodes ON research_lab_decisions(case_id,at);
ALTER TABLE research_probe_events ADD COLUMN lab_id uuid REFERENCES research_lab_protocols,
 ADD COLUMN decision_id uuid, ADD COLUMN lab_scope text;
ALTER TABLE research_probe_events DROP CONSTRAINT research_probe_events_name_check;
ALTER TABLE research_probe_events ADD CONSTRAINT research_probe_events_name_check CHECK(name IN (
 'form.step_leave','form.validation_block','form.field_refill','net.offline',
 'survey.shown','survey.effort','survey.fatigue','survey.skipped','check.assigned','check.shown',
 'check.go_field','check.confirmed','check.left','check.edit','check.not_shown'));
CREATE UNIQUE INDEX lab_once ON research_probe_events(actor_user_id,decision_id,name)
 WHERE decision_id IS NOT NULL AND name IN ('check.shown','check.confirmed','check.left','check.go_field','check.not_shown');
CREATE TABLE research_lab_snapshots (
 id uuid primary key, protocol uuid not null references research_lab_protocols,
 scope text not null, created_at timestamptz default clock_timestamp() not null,
 source_id uuid references research_lab_snapshots, payload text not null, digest text not null
);
CREATE TABLE research_lab_exports (
 id bigint generated always as identity primary key, snapshot uuid references research_lab_snapshots,
 actor text not null, kind text not null, at timestamptz not null default clock_timestamp()
);
CREATE FUNCTION lab_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable research snapshot'; END $$;
CREATE TRIGGER locked_lab BEFORE UPDATE OR DELETE ON research_lab_snapshots FOR EACH ROW EXECUTE FUNCTION lab_immutable();
ALTER TABLE research_lab_protocols ENABLE ROW LEVEL SECURITY;
ALTER TABLE research_lab_participation ENABLE ROW LEVEL SECURITY;
ALTER TABLE research_lab_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE research_lab_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE research_lab_exports ENABLE ROW LEVEL SECURITY;
