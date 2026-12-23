-- An imported RC enrolment never establishes an affirmative response.
UPDATE research_lab_participation SET left_at=clock_timestamp()
 WHERE left_at IS NULL AND notice IN ('automatic-v1','resume-v1');
ALTER TABLE research_lab_participation ADD COLUMN declined boolean NOT NULL DEFAULT false;
ALTER TABLE research_lab_decisions
 ADD COLUMN offline boolean,
 ADD COLUMN expected_seq integer CHECK(expected_seq IS NULL OR expected_seq>0);
ALTER TABLE research_probe_events
 ADD COLUMN invitation_probability double precision CHECK(invitation_probability BETWEEN 0 AND 1);
CREATE INDEX lab_participant_history ON research_lab_participation(protocol,actor,scope,joined_at DESC);
CREATE INDEX lab_day_submissions ON audit_events(actor_user_id,created_at,case_id) WHERE action='submit';
