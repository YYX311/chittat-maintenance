ALTER TABLE cases ADD COLUMN assigned_office_id text REFERENCES employees(user_id);

CREATE INDEX cases_office_assignee_idx ON cases(assigned_office_id, status) WHERE deleted_at IS NULL;

UPDATE cases c SET assigned_office_id = e.user_id
FROM employees e
WHERE e.active AND e.role IN ('office', 'manager')
  AND e.user_id = CASE
    WHEN c.source = 'office' THEN c.owner_user_id
    WHEN c.status IN ('submitted', 'needsInfo') THEN (
      SELECT a.actor_user_id FROM audit_events a
      WHERE a.case_id = c.id AND a.action = 'return' ORDER BY a.created_at DESC, a.id DESC LIMIT 1
    )
    ELSE c.data->>'lastConfirmedById'
  END;
