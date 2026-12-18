CREATE TABLE IF NOT EXISTS push_subscriptions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh_key text NOT NULL,
  auth_key text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('ios', 'android', 'desktop', 'unknown')),
  is_standalone_pwa boolean NOT NULL DEFAULT false,
  daily_digest_enabled boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_active_idx
  ON push_subscriptions(user_id, active);

CREATE TABLE IF NOT EXISTS staff_notifications (
  id text PRIMARY KEY,
  recipient_user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (
    kind IN (
      'caseReturned',
      'caseSubmitted',
      'inPlaceCorrectionNotice',
      'quoteApprovalNeeded',
      'dailyOfficeDigest'
    )
  ),
  action_required boolean NOT NULL,
  case_id text REFERENCES cases(id) ON DELETE CASCADE,
  service_no text,
  title text NOT NULL,
  body text NOT NULL,
  target_field_key text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_notifications_recipient_created_idx
  ON staff_notifications(recipient_user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS staff_notifications_recipient_unread_idx
  ON staff_notifications(recipient_user_id)
  WHERE read_at IS NULL;
