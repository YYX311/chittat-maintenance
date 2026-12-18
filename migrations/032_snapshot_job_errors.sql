ALTER TABLE analytics_refresh_jobs
  ADD COLUMN IF NOT EXISTS error text;
