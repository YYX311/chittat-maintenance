ALTER TABLE employees
  ADD COLUMN office_intake_member boolean NOT NULL DEFAULT false,
  ADD COLUMN accepting_office_cases boolean NOT NULL DEFAULT true;

CREATE INDEX audit_office_assignment_time ON audit_events(case_id, created_at)
  WHERE action = 'office-assignment';
