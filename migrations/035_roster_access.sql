-- A newly created employee is not automatically on the approved login list.
ALTER TABLE employees ADD COLUMN roster_scope text
  CHECK (roster_scope IN ('worker','office','dual','research'));
