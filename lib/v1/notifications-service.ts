import type { Staff } from "../access";
import type { Queryable } from "../case-service";
import { generateRequestId } from "./http";
import type {
  FieldKeyV1,
  MarkNotificationsReadV1Body,
  NotificationKindV1,
  NotificationsQueryV1,
  PushSubscriptionV1Body,
} from "./schemas";
import {
  deliverWebPushMessage,
  getVapidConfig,
  type VapidConfig,
} from "./web-push-crypto";

export interface PushSubscriptionResponseV1 {
  vapidPublicKey: string;
  subscribed: boolean;
  subscriptionId: string | null;
  dailyDigestEnabled: boolean;
  iosAddToHomeScreenRequired: boolean;
}

export interface NotificationItemV1 {
  id: string;
  kind: NotificationKindV1;
  actionRequired: boolean;
  caseId: string | null;
  serviceNo: string | null;
  title: string;
  body: string;
  targetFieldKey: FieldKeyV1 | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsListResponseV1 {
  unreadCount: number;
  actionRequiredUnreadCount: number;
  nextCursor: string | null;
  items: NotificationItemV1[];
}

export interface MarkNotificationsReadResponseV1 {
  markedCount: number;
  remainingUnreadCount: number;
}

export interface CreateStaffNotificationInput {
  recipientUserId: string;
  kind: NotificationKindV1;
  actionRequired: boolean;
  caseId?: string | null;
  serviceNo?: string | null;
  title: string;
  body: string;
  targetFieldKey?: FieldKeyV1 | null;
  createdAt?: Date;
}

export interface DispatchPushOptions {
  dailyDigestOnly?: boolean;
  vapid?: VapidConfig;
  fetchImpl?: typeof globalThis.fetch;
}

export interface DispatchPushSummary {
  attempted: number;
  delivered: number;
  deactivated: number;
  failed: number;
}

export interface DailyDigestRunOptions {
  now?: Date;
  vapid?: VapidConfig;
  fetchImpl?: typeof globalThis.fetch;
}

export interface DailyDigestRunSummary {
  ok: true;
  keepaliveAt: string;
  submittedCount: number;
  draftCount: number;
  revisionCount: number;
  totalPending: number;
  notificationsCreated: number;
  pushDelivered: number;
  pushDeactivated: number;
}

interface StaffNotificationRowDb {
  id: string;
  kind: NotificationKindV1;
  action_required: boolean;
  case_id: string | null;
  service_no: string | null;
  title: string;
  body: string;
  target_field_key: FieldKeyV1 | null;
  read_at: string | Date | null;
  created_at: string | Date;
}

function generateUuidV4(): string {
  return generateRequestId().toLowerCase();
}

function toIsoUtc(value: string | Date | null | undefined, fallback: Date): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return fallback.toISOString();
}

function toNullableIsoUtc(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return null;
}

function serializeNotificationRow(row: StaffNotificationRowDb, fallbackNow: Date): NotificationItemV1 {
  return {
    id: String(row.id),
    kind: row.kind,
    actionRequired: Boolean(row.action_required),
    caseId: row.case_id == null ? null : String(row.case_id),
    serviceNo: row.service_no == null ? null : String(row.service_no),
    title: String(row.title),
    body: String(row.body),
    targetFieldKey: row.target_field_key == null ? null : (String(row.target_field_key) as FieldKeyV1),
    readAt: toNullableIsoUtc(row.read_at),
    createdAt: toIsoUtc(row.created_at, fallbackNow),
  };
}

/**
 * Interface 6.1: POST /api/v1/notifications/subscriptions
 */
export async function managePushSubscriptionV1(
  client: Queryable,
  staff: Staff,
  body: PushSubscriptionV1Body,
  options: { vapid?: VapidConfig } = {},
): Promise<PushSubscriptionResponseV1> {
  const vapidPublicKey = (options.vapid ?? getVapidConfig()).publicKey;
  const iosAddToHomeScreenRequired = body.platform === "ios" && !body.isStandalonePwa;
  const effectiveDailyDigest = staff.role === "worker" ? false : body.dailyDigestEnabled;

  if (body.action === "getPublicKey") {
    const existingRes = await client.query(
      `SELECT id, daily_digest_enabled
       FROM push_subscriptions
       WHERE user_id = $1 AND active = true
       ORDER BY updated_at DESC, id DESC
       LIMIT 1`,
      [staff.userId],
    );

    if (existingRes.rows.length > 0) {
      const row = existingRes.rows[0] as { id: string; daily_digest_enabled: boolean };
      return {
        vapidPublicKey,
        subscribed: true,
        subscriptionId: String(row.id),
        dailyDigestEnabled: staff.role === "worker" ? false : Boolean(row.daily_digest_enabled),
        iosAddToHomeScreenRequired,
      };
    }

    return {
      vapidPublicKey,
      subscribed: false,
      subscriptionId: null,
      dailyDigestEnabled: false,
      iosAddToHomeScreenRequired,
    };
  }

  if (body.action === "upsert") {
    const subscriptionId = generateUuidV4();
    const upsertRes = await client.query(
      `INSERT INTO push_subscriptions (
         id, user_id, endpoint, p256dh_key, auth_key,
         platform, is_standalone_pwa, daily_digest_enabled, active, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, now())
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         p256dh_key = EXCLUDED.p256dh_key,
         auth_key = EXCLUDED.auth_key,
         platform = EXCLUDED.platform,
         is_standalone_pwa = EXCLUDED.is_standalone_pwa,
         daily_digest_enabled = EXCLUDED.daily_digest_enabled,
         active = true,
         updated_at = now()
       RETURNING id, daily_digest_enabled`,
      [
        subscriptionId,
        staff.userId,
        body.endpoint,
        body.p256dhKey,
        body.authKey,
        body.platform,
        body.isStandalonePwa,
        effectiveDailyDigest,
      ],
    );
    const saved = upsertRes.rows[0] as { id: string; daily_digest_enabled: boolean };
    return {
      vapidPublicKey,
      subscribed: true,
      subscriptionId: String(saved.id),
      dailyDigestEnabled: staff.role === "worker" ? false : Boolean(saved.daily_digest_enabled),
      iosAddToHomeScreenRequired,
    };
  }

  // action === "unsubscribe"
  await client.query(
    `UPDATE push_subscriptions
     SET active = false, updated_at = now()
     WHERE user_id = $1 AND endpoint = $2`,
    [staff.userId, body.endpoint],
  );

  return {
    vapidPublicKey,
    subscribed: false,
    subscriptionId: null,
    dailyDigestEnabled: false,
    iosAddToHomeScreenRequired,
  };
}

function workspaceNotificationKinds(staff: Staff): NotificationKindV1[] {
  return staff.role === "worker"
    ? ["caseReturned", "inPlaceCorrectionNotice"]
    : ["caseSubmitted", "dailyOfficeDigest"];
}

// Returns stay in the case history. Only the current request belongs in the
// notification inbox, even if a previous round was never marked as read.
const currentReturnFilter = `(kind <> 'caseReturned' OR EXISTS (
  SELECT 1 FROM cases c
  WHERE c.id = staff_notifications.case_id
    AND c.owner_user_id = staff_notifications.recipient_user_id
    AND c.deleted_at IS NULL AND c.status = 'needsInfo'
    AND (c.stage_entered_at IS NULL OR staff_notifications.created_at >= date_trunc('milliseconds', c.stage_entered_at))
))`;

const currentOfficeReviewFilter = `(kind <> 'caseSubmitted' OR EXISTS (
  SELECT 1 FROM cases c WHERE c.id = staff_notifications.case_id
    AND EXISTS (
      SELECT 1 FROM employees recipient
      WHERE recipient.user_id=staff_notifications.recipient_user_id AND recipient.active
        AND recipient.office_intake_member AND recipient.role IN ('office','manager')
    )
    AND (c.assigned_office_id = staff_notifications.recipient_user_id OR (
      c.source='worker' AND c.owner_user_id<>staff_notifications.recipient_user_id
      AND NOT EXISTS (
        SELECT 1 FROM employees handler WHERE handler.user_id=c.assigned_office_id
          AND handler.active AND handler.office_intake_member AND handler.role IN ('office','manager')
      )
    ))
    AND NOT EXISTS (
      SELECT 1 FROM staff_notifications newer
      WHERE newer.case_id = c.id AND newer.kind = 'caseSubmitted'
        AND newer.recipient_user_id = staff_notifications.recipient_user_id
        AND (newer.created_at, newer.id) > (staff_notifications.created_at, staff_notifications.id)
    )
    AND c.deleted_at IS NULL AND c.status = 'submitted'
    AND (c.stage_entered_at IS NULL OR staff_notifications.created_at >= date_trunc('milliseconds', c.stage_entered_at))
))`;

const workspaceNotificationFilter =
  `recipient_user_id = $1 AND kind = ANY($2::text[])
   AND target_field_key IS DISTINCT FROM 'customerSignature' AND ${currentReturnFilter} AND ${currentOfficeReviewFilter}`;

/**
 * Interface 6.2: GET /api/v1/notifications
 */
export async function listNotificationsV1(
  client: Queryable,
  staff: Staff,
  query: NotificationsQueryV1,
  options: { now?: Date } = {},
): Promise<NotificationsListResponseV1> {
  const now = options.now ?? new Date();
  const scope = [staff.userId, workspaceNotificationKinds(staff)];

  const countsRes = await client.query(
    `SELECT
       COUNT(*)::int AS unread_count,
       COUNT(*) FILTER (WHERE action_required = true)::int AS action_required_unread_count
     FROM staff_notifications
     WHERE ${workspaceNotificationFilter} AND read_at IS NULL`,
    scope,
  );

  const unreadCount = Number(countsRes.rows[0]?.unread_count ?? 0);
  const actionRequiredUnreadCount = Number(countsRes.rows[0]?.action_required_unread_count ?? 0);

  const params: unknown[] = [...scope];
  const conditions = [workspaceNotificationFilter];

  if (query.unreadOnly) {
    conditions.push("read_at IS NULL");
  }

  if (query.cursor) {
    params.push(query.cursor.createdAt, query.cursor.id);
    const tsIdx = params.length - 1;
    const idIdx = params.length;
    conditions.push(`(created_at, id) < ($${tsIdx}::timestamptz, $${idIdx})`);
  }

  params.push(query.limit + 1);
  const limitIdx = params.length;

  const listRes = await client.query(
    `SELECT id, kind, action_required, case_id, service_no, title, body, target_field_key, read_at, created_at
     FROM staff_notifications
     WHERE ${conditions.join(" AND ")}
     ORDER BY created_at DESC, id DESC
     LIMIT $${limitIdx}`,
    params,
  );

  const rows = listRes.rows as StaffNotificationRowDb[];
  const hasMore = rows.length > query.limit;
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
  const items = pageRows.map((row) => serializeNotificationRow(row, now));
  const lastItem = items.length > 0 ? items[items.length - 1] : null;
  const nextCursor = hasMore && lastItem ? `${lastItem.createdAt}|${lastItem.id}` : null;

  return {
    unreadCount,
    actionRequiredUnreadCount,
    nextCursor,
    items,
  };
}

/**
 * Interface 6.3: POST /api/v1/notifications/read
 */
export async function markNotificationsReadV1(
  client: Queryable,
  staff: Staff,
  body: MarkNotificationsReadV1Body,
): Promise<MarkNotificationsReadResponseV1> {
  const scope = [staff.userId, workspaceNotificationKinds(staff)];
  const updateRes = body.markAll
    ? await client.query(
        `UPDATE staff_notifications
         SET read_at = now()
         WHERE ${workspaceNotificationFilter} AND read_at IS NULL
         RETURNING id`,
        scope,
      )
    : await client.query(
        `UPDATE staff_notifications
         SET read_at = now()
         WHERE ${workspaceNotificationFilter} AND id = ANY($3::text[]) AND read_at IS NULL
         RETURNING id`,
        [...scope, body.notificationIds],
      );

  const remainingRes = await client.query(
    `SELECT COUNT(*)::int AS remaining_unread_count
     FROM staff_notifications
     WHERE ${workspaceNotificationFilter} AND read_at IS NULL`,
    scope,
  );

  return {
    markedCount: updateRes.rows.length,
    remainingUnreadCount: Number(remainingRes.rows[0]?.remaining_unread_count ?? 0),
  };
}

/**
 * Inserts a real staff_notifications row for a recipient.
 */
export async function createStaffNotificationV1(
  client: Queryable,
  input: CreateStaffNotificationInput,
): Promise<NotificationItemV1> {
  const id = generateUuidV4();
  const createdAt = input.createdAt ?? new Date();
  const res = await client.query(
    `INSERT INTO staff_notifications (
       id, recipient_user_id, kind, action_required,
       case_id, service_no, title, body, target_field_key, read_at, created_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, $10::timestamptz)
     RETURNING id, kind, action_required, case_id, service_no, title, body, target_field_key, read_at, created_at`,
    [
      id,
      input.recipientUserId,
      input.kind,
      input.actionRequired,
      input.caseId ?? null,
      input.serviceNo ?? null,
      input.title,
      input.body,
      input.targetFieldKey ?? null,
      createdAt.toISOString(),
    ],
  );
  return serializeNotificationRow(res.rows[0] as StaffNotificationRowDb, createdAt);
}

export async function hasActivePushSubscriptionV1(
  client: Queryable,
  userId: string,
): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM push_subscriptions WHERE user_id = $1 AND active = true LIMIT 1`,
    [userId],
  );
  return res.rows.length > 0;
}

/**
 * Sequentially dispatches Web Push messages to all active subscriptions of a user.
 * Automatically marks subscriptions inactive (active = false) on HTTP 404 or 410.
 */
export async function dispatchPushForUserV1(
  client: Queryable,
  userId: string,
  payload: Record<string, unknown>,
  options: DispatchPushOptions = {},
): Promise<DispatchPushSummary> {
  const subsRes = await client.query(
    options.dailyDigestOnly
      ? `SELECT id, endpoint, p256dh_key, auth_key
         FROM push_subscriptions
         WHERE user_id = $1 AND active = true AND daily_digest_enabled = true
         ORDER BY updated_at DESC, id DESC`
      : `SELECT id, endpoint, p256dh_key, auth_key
         FROM push_subscriptions
         WHERE user_id = $1 AND active = true
         ORDER BY updated_at DESC, id DESC`,
    [userId],
  );

  let attempted = 0;
  let delivered = 0;
  let deactivated = 0;
  let failed = 0;

  for (const rawRow of subsRes.rows) {
    const row = rawRow as {
      id: string;
      endpoint: string;
      p256dh_key: string;
      auth_key: string;
    };
    attempted += 1;

    try {
      const delivery = await deliverWebPushMessage({
        subscription: {
          endpoint: String(row.endpoint),
          p256dhKey: String(row.p256dh_key),
          authKey: String(row.auth_key),
        },
        payload,
        vapid: options.vapid,
        fetchImpl: options.fetchImpl,
      });

      if (delivery.ok) {
        delivered += 1;
      } else if (delivery.expired) {
        await client.query(
          `UPDATE push_subscriptions
           SET active = false, updated_at = now()
           WHERE id = $1`,
          [row.id],
        );
        deactivated += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return { attempted, delivered, deactivated, failed };
}

/**
 * Scheduled daily HK 09:00 office backlog digest + Supabase Free keepalive query.
 * Strictly sequential queries for Hyperdrive max: 1 safety.
 */
export async function runDailyOfficeDigestAndKeepaliveV1(
  client: Queryable,
  options: DailyDigestRunOptions = {},
): Promise<DailyDigestRunSummary> {
  const now = options.now ?? new Date();

  const backlogRes = await client.query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'submitted')::int AS submitted_count,
       COUNT(*) FILTER (WHERE status = 'draft')::int AS draft_count,
       COUNT(*) FILTER (WHERE status = 'revision')::int AS revision_count
     FROM cases
     WHERE deleted_at IS NULL`,
  );

  const submittedCount = Number(backlogRes.rows[0]?.submitted_count ?? 0);
  const draftCount = Number(backlogRes.rows[0]?.draft_count ?? 0);
  const revisionCount = Number(backlogRes.rows[0]?.revision_count ?? 0);
  const totalPending = submittedCount + draftCount + revisionCount;

  let notificationsCreated = 0;
  let pushDelivered = 0;
  let pushDeactivated = 0;

  if (totalPending > 0) {
    const recipientsRes = await client.query(
      `SELECT e.user_id
       FROM employees e
       INNER JOIN "user" u ON u.id = e.user_id
       WHERE e.active = true AND e.role IN ('office', 'manager')
       ORDER BY e.user_id ASC`,
    );

    const title = `維修部每日待處理匯總（共 ${totalPending} 單）`;
    const body = `目前有 ${submittedCount} 單待覆核、${draftCount} 單報價草稿、${revisionCount} 單修改中。`;

    for (const rawRecipient of recipientsRes.rows) {
      const recipientUserId = String((rawRecipient as { user_id: string }).user_id);
      const created = await createStaffNotificationV1(client, {
        recipientUserId,
        kind: "dailyOfficeDigest",
        actionRequired: false,
        caseId: null,
        serviceNo: null,
        title,
        body,
        targetFieldKey: null,
        createdAt: now,
      });
      notificationsCreated += 1;

      const pushResult = await dispatchPushForUserV1(
        client,
        recipientUserId,
        {
          notificationId: created.id,
          kind: "dailyOfficeDigest",
          actionRequired: false,
          title,
          body,
          caseId: null,
          serviceNo: null,
        },
        {
          dailyDigestOnly: true,
          vapid: options.vapid,
          fetchImpl: options.fetchImpl,
        },
      );
      pushDelivered += pushResult.delivered;
      pushDeactivated += pushResult.deactivated;
    }
  }

  return {
    ok: true,
    keepaliveAt: now.toISOString(),
    submittedCount,
    draftCount,
    revisionCount,
    totalPending,
    notificationsCreated,
    pushDelivered,
    pushDeactivated,
  };
}
