import { ApiV1Error } from "../../api/v1/client";
import type {
  FieldKey,
  PatchCaseFieldsV1,
  StaffRole,
  SyncBatchOperationV1,
  SyncBatchResultItemV1,
  SyncBatchV1Request,
  SyncBatchV1Response,
  UploadCaseAssetV1Input,
  UploadCaseAssetV1Response,
} from "../../api/v1/types";
import { generateClientIdV4 } from "../case-form/createCaseV1";
import {
  offlineDb,
  type OfflineSyncStore,
  type SyncConflictRecord,
} from "./offlineDb";

export const MAX_SYNC_BATCH_SIZE = 25;
export const UNAUTHORIZED_SYNC_MESSAGE =
  "登入已過期，請重新登入後繼續同步（本機草稿已保留）。";

export type UploadAssetFn = (
  caseId: string,
  input: UploadCaseAssetV1Input,
  options: { workspaceRole?: StaffRole; idempotencyKey: string },
) => Promise<UploadCaseAssetV1Response>;

export type SyncBatchFn = (
  body: SyncBatchV1Request,
  options: { workspaceRole?: StaffRole },
) => Promise<SyncBatchV1Response>;

export interface FlushOfflineQueuesParams {
  uploadAsset: UploadAssetFn;
  syncBatch: SyncBatchFn;
  workspaceRole?: StaffRole;
  offlineDurationMs?: number;
  db?: OfflineSyncStore;
  nowIso?: () => string;
}

export interface FlushOfflineQueuesResult {
  photosUploaded: number;
  photosDeduplicated: number;
  photosFailed: number;
  appliedCount: number;
  duplicateCount: number;
  conflictCount: number;
  rejectedCount: number;
  unauthorized: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  savedConflicts: SyncConflictRecord[];
  rejectedResults: SyncBatchResultItemV1[];
  batchesSent: number;
}

function isUnauthorizedError(error: unknown): boolean {
  if (error instanceof ApiV1Error) {
    return error.status === 401 || error.errorCode === "UNAUTHORIZED";
  }
  if (error && typeof error === "object") {
    const candidate = error as { status?: unknown; errorCode?: unknown };
    return (
      candidate.status === 401 || candidate.errorCode === "UNAUTHORIZED"
    );
  }
  return false;
}

/**
 * Flushes offline queues in strict order:
 * 1. Serially uploads pending photoUploadQueue items via POST /api/v1/cases/{caseId}/assets
 *    (updating each photo's assetKey and patching matching outbox references).
 * 2. Batches up to 25 offlineOutbox operations into POST /api/v1/sync/batch.
 * 3. Clears applied/duplicate ops, moves conflict ops to syncConflicts (never silently overwriting),
 *    and retains all outbox items untouched on 401 UNAUTHORIZED.
 */
export async function flushOfflineQueues(
  params: FlushOfflineQueuesParams,
): Promise<FlushOfflineQueuesResult> {
  const store = params.db ?? offlineDb;
  const nowIso = params.nowIso ?? (() => new Date().toISOString());
  const offlineDurationMs = Math.max(
    0,
    Math.min(604_800_000, Math.round(params.offlineDurationMs ?? 0)),
  );

  const summary: FlushOfflineQueuesResult = {
    photosUploaded: 0,
    photosDeduplicated: 0,
    photosFailed: 0,
    appliedCount: 0,
    duplicateCount: 0,
    conflictCount: 0,
    rejectedCount: 0,
    unauthorized: false,
    errorCode: null,
    errorMessage: null,
    savedConflicts: [],
    rejectedResults: [],
    batchesSent: 0,
  };

  // Step 1: Serial photo upload queue
  const pendingPhotos = await store.listPhotos(["pending", "failed"]);
  for (const photo of pendingPhotos) {
    await store.updatePhoto(photo.id, {
      status: "uploading",
      errorMessage: null,
    });
    try {
      const uploaded = await params.uploadAsset(
        photo.caseId,
        {
          file: photo.blob,
          fileName: photo.fileName,
          sha256: photo.sha256,
          originalByteSize: photo.originalByteSize,
          capturedAt: photo.capturedAt,
        },
        {
          workspaceRole: params.workspaceRole,
          idempotencyKey: photo.idempotencyKey,
        },
      );
      await store.updatePhoto(photo.id, {
        status: "uploaded",
        assetKey: uploaded.assetKey,
        url: uploaded.url,
        deduplicated: uploaded.deduplicated,
        errorMessage: null,
      });
      summary.photosUploaded += 1;
      if (uploaded.deduplicated) {
        summary.photosDeduplicated += 1;
      }

      // Patch any queued outbox patchCase photo placeholders that match this photo id
      const currentOutbox = await store.listOutbox();
      for (const op of currentOutbox) {
        if (
          op.caseId === photo.caseId &&
          op.kind === "patchCase" &&
          op.patchPayload?.fields?.photos
        ) {
          let changed = false;
          const nextPhotos = op.patchPayload.fields.photos.map((entry) => {
            if (entry.id === photo.id && entry.assetKey !== uploaded.assetKey) {
              changed = true;
              return { ...entry, assetKey: uploaded.assetKey };
            }
            return entry;
          });
          if (changed) {
            await store.updateOutboxOperation({
              ...op,
              patchPayload: {
                ...op.patchPayload,
                fields: {
                  ...op.patchPayload.fields,
                  photos: nextPhotos,
                },
              },
            });
          }
        }
      }
    } catch (error) {
      if (isUnauthorizedError(error)) {
        await store.updatePhoto(photo.id, {
          status: "pending",
          errorMessage: UNAUTHORIZED_SYNC_MESSAGE,
        });
        summary.unauthorized = true;
        summary.errorCode = "UNAUTHORIZED";
        summary.errorMessage = UNAUTHORIZED_SYNC_MESSAGE;
        return summary;
      }
      const message =
        error instanceof Error ? error.message : "相片上傳失敗，稍後將重試。";
      await store.updatePhoto(photo.id, {
        status: "failed",
        errorMessage: message,
      });
      summary.photosFailed += 1;
    }
  }

  // Step 2: Replay offlineOutbox in batches of up to 25 operations
  const allOutbox = await store.listOutbox();
  if (allOutbox.length === 0) {
    return summary;
  }

  for (let offset = 0; offset < allOutbox.length; offset += MAX_SYNC_BATCH_SIZE) {
    const chunk = allOutbox.slice(offset, offset + MAX_SYNC_BATCH_SIZE);
    const operations: SyncBatchOperationV1[] = chunk.map((entry) => ({
      operationId: entry.operationId,
      kind: entry.kind,
      caseId: entry.caseId,
      baseServerVersion: entry.baseServerVersion,
      queuedAt: entry.queuedAt,
      retryCount: entry.retryCount,
      createPayload: entry.createPayload,
      patchPayload: entry.patchPayload,
      submitPayload: entry.submitPayload,
    }));
    const chunkById = new Map(operations.map((op) => [op.operationId, op]));

    let response: SyncBatchV1Response;
    try {
      response = await params.syncBatch(
        {
          batchId: generateClientIdV4(),
          offlineDurationMs,
          operations,
        },
        { workspaceRole: params.workspaceRole },
      );
      summary.batchesSent += 1;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        summary.unauthorized = true;
        summary.errorCode = "UNAUTHORIZED";
        summary.errorMessage = UNAUTHORIZED_SYNC_MESSAGE;
        return summary;
      }
      // Increment retryCount on transient failures while keeping outbox intact
      for (const entry of chunk) {
        await store.updateOutboxOperation({
          ...entry,
          retryCount: Math.min(100, entry.retryCount + 1),
        });
      }
      if (error instanceof ApiV1Error) {
        summary.errorCode = error.errorCode;
        summary.errorMessage = error.message;
      } else {
        summary.errorCode = "SYNC_NETWORK_ERROR";
        summary.errorMessage =
          error instanceof Error ? error.message : "同步失敗，請稍後重試。";
      }
      return summary;
    }

    const toRemoveIds: string[] = [];
    for (const item of response.results) {
      if (item.outcome === "applied") {
        summary.appliedCount += 1;
        toRemoveIds.push(item.operationId);
      } else if (item.outcome === "duplicate") {
        summary.duplicateCount += 1;
        toRemoveIds.push(item.operationId);
      } else if (item.outcome === "conflict") {
        summary.conflictCount += 1;
        toRemoveIds.push(item.operationId);
        const localOp = chunkById.get(item.operationId);
        if (localOp && item.conflictDetail) {
          const conflictRecord: SyncConflictRecord = {
            operationId: item.operationId,
            caseId: item.caseId,
            serviceNo: item.serviceNo,
            conflictDetail: item.conflictDetail,
            localOperation: localOp,
            errorMessage: item.errorMessage,
            createdAt: nowIso(),
          };
          await store.saveConflict(conflictRecord);
          summary.savedConflicts.push(conflictRecord);
        }
      } else if (item.outcome === "rejected") {
        summary.rejectedCount += 1;
        toRemoveIds.push(item.operationId);
        summary.rejectedResults.push(item);
      }
    }

    await store.removeOutboxOperations(toRemoveIds);
  }

  return summary;
}

export type ConflictFieldChoice = "keepLocal" | "keepServer";

/**
 * Builds a new patchCase SyncBatchOperationV1 grounded on conflictDetail.currentServerVersion
 * after the user manually chooses keepLocal vs keepServer per conflicting field.
 */
export function buildResolvedConflictOperation(
  conflict: SyncConflictRecord,
  choices: Record<string, ConflictFieldChoice>,
  nextOperationId = generateClientIdV4(),
): SyncBatchOperationV1 {
  const baseFields: PatchCaseFieldsV1 = {
    ...(conflict.localOperation.patchPayload?.fields ?? {}),
  };

  for (const field of conflict.conflictDetail.conflictingFields) {
    const key = `${field.fieldKey}:${field.itemId ?? ""}`;
    const choice = choices[key] ?? "keepServer";
    const chosenValue =
      choice === "keepLocal" ? field.clientValue : field.serverValue;
    (baseFields as Record<string, unknown>)[field.fieldKey as FieldKey] =
      chosenValue;
  }

  return {
    operationId: nextOperationId,
    kind: "patchCase",
    caseId: conflict.caseId,
    baseServerVersion: conflict.conflictDetail.currentServerVersion,
    queuedAt: new Date().toISOString(),
    retryCount: 0,
    createPayload: null,
    patchPayload: {
      fields: baseFields,
      correctionReasons:
        conflict.localOperation.patchPayload?.correctionReasons ?? [],
    },
    submitPayload: null,
  };
}
