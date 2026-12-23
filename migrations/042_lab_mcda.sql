CREATE TABLE research_mcda_profiles (
 id uuid PRIMARY KEY, name text NOT NULL, version integer NOT NULL,
 options jsonb NOT NULL, actor text NOT NULL REFERENCES "user"(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(name,version)
);
CREATE TABLE research_mcda_runs (
 id uuid PRIMARY KEY, snapshot uuid NOT NULL REFERENCES research_lab_snapshots,
 actor text NOT NULL REFERENCES "user"(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version text NOT NULL, digest text NOT NULL, options jsonb NOT NULL, result jsonb NOT NULL
);
CREATE INDEX research_mcda_by_snapshot ON research_mcda_runs(snapshot,created_at DESC);
CREATE TRIGGER immutable_mcda BEFORE UPDATE OR DELETE ON research_mcda_runs FOR EACH ROW EXECUTE FUNCTION lab_immutable();
ALTER TABLE research_mcda_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE research_mcda_runs ENABLE ROW LEVEL SECURITY;
CREATE INDEX lab_events_by_case ON research_probe_events(lab_id,lab_scope,case_id,actor_user_id,at);
CREATE INDEX lab_decisions_by_case ON research_lab_decisions(protocol,scope,case_id,actor,at);
