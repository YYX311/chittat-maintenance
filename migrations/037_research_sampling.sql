-- Existing date bookmarks remain monitoring history. Never retroactively
-- designate them as experimental cohorts.
ALTER TABLE research_periods
  ADD COLUMN sample_rule text CHECK (sample_rule = 'first-review-v1'),
  ADD COLUMN ended_at timestamptz,
  ADD COLUMN frozen_sample jsonb,
  ADD CONSTRAINT sampling_end CHECK (
    (ended_at IS NULL AND frozen_sample IS NULL) OR
    (ended_at > started_at AND frozen_sample IS NOT NULL AND sample_rule IS NOT NULL)
  );

CREATE UNIQUE INDEX research_one_active_sample ON research_periods ((true))
  WHERE sample_rule IS NOT NULL AND ended_at IS NULL;
