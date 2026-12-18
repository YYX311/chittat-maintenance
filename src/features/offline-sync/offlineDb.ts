import Dexie, { type Table } from "dexie";
import type {
  SyncBatchOperationV1,
  SyncConflictDetailV1,
} from "../../api/v1/types";

export interface OfflineDraftRecord {
  caseId: string;
  serviceNo: string;
  baseServerVersion: number | null;
  payload: Record<string, unknown>;
  updatedAt: string;
}

export interface OfflineOutboxRecord extends SyncBatchOperationV1 {
  /** Monotonic ordering key to preserve FIFO replay across identical timestamps */
  seq: number;
}

export type PhotoUploadStatus = "pending" | "uploading" | "uploaded" | "failed";

export interface PhotoUploadQueueRecord {
  id: string;
  caseId: string;
  idempotencyKey: string;
  fileName: string;
  mimeType: string;
  sha256: string;
  originalByteSize: number;
  capturedAt: string;
  blob: Blob;
  status: PhotoUploadStatus;
  assetKey: string | null;
  url?: string | null;
  deduplicated?: boolean;
  errorMessage: string | null;
  queuedAt: string;
}

export interface SyncConflictRecord {
  operationId: string;
  caseId: string;
  serviceNo: string | null;
  conflictDetail: SyncConflictDetailV1;
  localOperation: SyncBatchOperationV1;
  errorMessage: string | null;
  createdAt: string;
}

export class ChittatOfflineDb extends Dexie {
  offlineDrafts!: Table<OfflineDraftRecord, string>;
  offlineOutbox!: Table<OfflineOutboxRecord, string>;
  photoUploadQueue!: Table<PhotoUploadQueueRecord, string>;
  syncConflicts!: Table<SyncConflictRecord, string>;

  constructor(name = "ChittatOfflineDb") {
    super(name);
    this.version(1).stores({
      offlineDrafts: "caseId, updatedAt",
      offlineOutbox: "operationId, seq, caseId, queuedAt, kind",
      photoUploadQueue: "id, caseId, status, sha256, queuedAt",
      syncConflicts: "operationId, caseId, createdAt",
    });
  }
}

export interface OfflineQueueCounts {
  draftCount: number;
  outboxCount: number;
  pendingPhotoCount: number;
  conflictCount: number;
}

export interface OfflineSyncStore {
  readonly isIndexedDbBacked: boolean;
  saveDraft(draft: OfflineDraftRecord): Promise<void>;
  getDraft(caseId: string): Promise<OfflineDraftRecord | undefined>;
  listDrafts(): Promise<OfflineDraftRecord[]>;
  deleteDraft(caseId: string): Promise<void>;

  enqueueOperation(op: SyncBatchOperationV1): Promise<OfflineOutboxRecord>;
  listOutbox(): Promise<OfflineOutboxRecord[]>;
  updateOutboxOperation(op: OfflineOutboxRecord): Promise<void>;
  removeOutboxOperations(operationIds: string[]): Promise<void>;

  enqueuePhoto(
    photo: Omit<PhotoUploadQueueRecord, "status" | "assetKey" | "errorMessage"> & {
      status?: PhotoUploadStatus;
      assetKey?: string | null;
      errorMessage?: string | null;
    },
  ): Promise<PhotoUploadQueueRecord>;
  listPhotos(statusFilter?: PhotoUploadStatus[]): Promise<PhotoUploadQueueRecord[]>;
  updatePhoto(
    id: string,
    patch: Partial<Omit<PhotoUploadQueueRecord, "id">>,
  ): Promise<void>;
  removePhoto(id: string): Promise<void>;

  saveConflict(conflict: SyncConflictRecord): Promise<void>;
  listConflicts(): Promise<SyncConflictRecord[]>;
  getConflict(operationId: string): Promise<SyncConflictRecord | undefined>;
  removeConflict(operationId: string): Promise<void>;

  getCounts(): Promise<OfflineQueueCounts>;
  clearAll(): Promise<void>;
}

function hasIndexedDbSupport(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

class MemoryOfflineSyncStore implements OfflineSyncStore {
  readonly isIndexedDbBacked = false;
  private seqCounter = 0;
  private drafts = new Map<string, OfflineDraftRecord>();
  private outbox = new Map<string, OfflineOutboxRecord>();
  private photos = new Map<string, PhotoUploadQueueRecord>();
  private conflicts = new Map<string, SyncConflictRecord>();

  async saveDraft(draft: OfflineDraftRecord): Promise<void> {
    this.drafts.set(draft.caseId, { ...draft });
  }

  async getDraft(caseId: string): Promise<OfflineDraftRecord | undefined> {
    return this.drafts.get(caseId);
  }

  async listDrafts(): Promise<OfflineDraftRecord[]> {
    return Array.from(this.drafts.values()).sort((a, b) =>
      a.updatedAt.localeCompare(b.updatedAt),
    );
  }

  async deleteDraft(caseId: string): Promise<void> {
    this.drafts.delete(caseId);
  }

  async enqueueOperation(op: SyncBatchOperationV1): Promise<OfflineOutboxRecord> {
    const existing = this.outbox.get(op.operationId);
    const record: OfflineOutboxRecord = {
      ...op,
      seq: existing ? existing.seq : ++this.seqCounter,
    };
    this.outbox.set(op.operationId, record);
    return record;
  }

  async listOutbox(): Promise<OfflineOutboxRecord[]> {
    return Array.from(this.outbox.values()).sort(
      (a, b) => a.seq - b.seq || a.queuedAt.localeCompare(b.queuedAt),
    );
  }

  async updateOutboxOperation(op: OfflineOutboxRecord): Promise<void> {
    this.outbox.set(op.operationId, { ...op });
  }

  async removeOutboxOperations(operationIds: string[]): Promise<void> {
    for (const id of operationIds) {
      this.outbox.delete(id);
    }
  }

  async enqueuePhoto(
    photo: Omit<PhotoUploadQueueRecord, "status" | "assetKey" | "errorMessage"> & {
      status?: PhotoUploadStatus;
      assetKey?: string | null;
      errorMessage?: string | null;
    },
  ): Promise<PhotoUploadQueueRecord> {
    const record: PhotoUploadQueueRecord = {
      ...photo,
      status: photo.status ?? "pending",
      assetKey: photo.assetKey ?? null,
      errorMessage: photo.errorMessage ?? null,
    };
    this.photos.set(record.id, record);
    return record;
  }

  async listPhotos(
    statusFilter?: PhotoUploadStatus[],
  ): Promise<PhotoUploadQueueRecord[]> {
    const list = Array.from(this.photos.values()).sort((a, b) =>
      a.queuedAt.localeCompare(b.queuedAt),
    );
    if (!statusFilter || statusFilter.length === 0) return list;
    return list.filter((p) => statusFilter.includes(p.status));
  }

  async updatePhoto(
    id: string,
    patch: Partial<Omit<PhotoUploadQueueRecord, "id">>,
  ): Promise<void> {
    const existing = this.photos.get(id);
    if (!existing) return;
    this.photos.set(id, { ...existing, ...patch });
  }

  async removePhoto(id: string): Promise<void> {
    this.photos.delete(id);
  }

  async saveConflict(conflict: SyncConflictRecord): Promise<void> {
    this.conflicts.set(conflict.operationId, { ...conflict });
  }

  async listConflicts(): Promise<SyncConflictRecord[]> {
    return Array.from(this.conflicts.values()).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }

  async getConflict(operationId: string): Promise<SyncConflictRecord | undefined> {
    return this.conflicts.get(operationId);
  }

  async removeConflict(operationId: string): Promise<void> {
    this.conflicts.delete(operationId);
  }

  async getCounts(): Promise<OfflineQueueCounts> {
    const pendingPhotos = await this.listPhotos(["pending", "uploading", "failed"]);
    return {
      draftCount: this.drafts.size,
      outboxCount: this.outbox.size,
      pendingPhotoCount: pendingPhotos.length,
      conflictCount: this.conflicts.size,
    };
  }

  async clearAll(): Promise<void> {
    this.seqCounter = 0;
    this.drafts.clear();
    this.outbox.clear();
    this.photos.clear();
    this.conflicts.clear();
  }
}

class DexieOfflineSyncStore implements OfflineSyncStore {
  readonly isIndexedDbBacked = true;
  private db: ChittatOfflineDb;
  private seqSeed = Date.now();

  constructor(name = "ChittatOfflineDb") {
    this.db = new ChittatOfflineDb(name);
  }

  async saveDraft(draft: OfflineDraftRecord): Promise<void> {
    await this.db.offlineDrafts.put(draft);
  }

  async getDraft(caseId: string): Promise<OfflineDraftRecord | undefined> {
    return this.db.offlineDrafts.get(caseId);
  }

  async listDrafts(): Promise<OfflineDraftRecord[]> {
    return this.db.offlineDrafts.orderBy("updatedAt").toArray();
  }

  async deleteDraft(caseId: string): Promise<void> {
    await this.db.offlineDrafts.delete(caseId);
  }

  async enqueueOperation(op: SyncBatchOperationV1): Promise<OfflineOutboxRecord> {
    const existing = await this.db.offlineOutbox.get(op.operationId);
    const record: OfflineOutboxRecord = {
      ...op,
      seq: existing ? existing.seq : ++this.seqSeed,
    };
    await this.db.offlineOutbox.put(record);
    return record;
  }

  async listOutbox(): Promise<OfflineOutboxRecord[]> {
    return this.db.offlineOutbox.orderBy("seq").toArray();
  }

  async updateOutboxOperation(op: OfflineOutboxRecord): Promise<void> {
    await this.db.offlineOutbox.put(op);
  }

  async removeOutboxOperations(operationIds: string[]): Promise<void> {
    if (operationIds.length === 0) return;
    await this.db.offlineOutbox.bulkDelete(operationIds);
  }

  async enqueuePhoto(
    photo: Omit<PhotoUploadQueueRecord, "status" | "assetKey" | "errorMessage"> & {
      status?: PhotoUploadStatus;
      assetKey?: string | null;
      errorMessage?: string | null;
    },
  ): Promise<PhotoUploadQueueRecord> {
    const record: PhotoUploadQueueRecord = {
      ...photo,
      status: photo.status ?? "pending",
      assetKey: photo.assetKey ?? null,
      errorMessage: photo.errorMessage ?? null,
    };
    await this.db.photoUploadQueue.put(record);
    return record;
  }

  async listPhotos(
    statusFilter?: PhotoUploadStatus[],
  ): Promise<PhotoUploadQueueRecord[]> {
    const all = await this.db.photoUploadQueue.orderBy("queuedAt").toArray();
    if (!statusFilter || statusFilter.length === 0) return all;
    return all.filter((p) => statusFilter.includes(p.status));
  }

  async updatePhoto(
    id: string,
    patch: Partial<Omit<PhotoUploadQueueRecord, "id">>,
  ): Promise<void> {
    await this.db.photoUploadQueue.update(id, patch);
  }

  async removePhoto(id: string): Promise<void> {
    await this.db.photoUploadQueue.delete(id);
  }

  async saveConflict(conflict: SyncConflictRecord): Promise<void> {
    await this.db.syncConflicts.put(conflict);
  }

  async listConflicts(): Promise<SyncConflictRecord[]> {
    return this.db.syncConflicts.orderBy("createdAt").toArray();
  }

  async getConflict(operationId: string): Promise<SyncConflictRecord | undefined> {
    return this.db.syncConflicts.get(operationId);
  }

  async removeConflict(operationId: string): Promise<void> {
    await this.db.syncConflicts.delete(operationId);
  }

  async getCounts(): Promise<OfflineQueueCounts> {
    const [draftCount, outboxCount, pendingPhotos, conflictCount] =
      await Promise.all([
        this.db.offlineDrafts.count(),
        this.db.offlineOutbox.count(),
        this.listPhotos(["pending", "uploading", "failed"]),
        this.db.syncConflicts.count(),
      ]);
    return {
      draftCount,
      outboxCount,
      pendingPhotoCount: pendingPhotos.length,
      conflictCount,
    };
  }

  async clearAll(): Promise<void> {
    await Promise.all([
      this.db.offlineDrafts.clear(),
      this.db.offlineOutbox.clear(),
      this.db.photoUploadQueue.clear(),
      this.db.syncConflicts.clear(),
    ]);
  }
}

export function createOfflineSyncStore(options?: {
  forceMemory?: boolean;
  dbName?: string;
}): OfflineSyncStore {
  if (options?.forceMemory || !hasIndexedDbSupport()) {
    return new MemoryOfflineSyncStore();
  }
  return new DexieOfflineSyncStore(options?.dbName);
}

export const offlineDb: OfflineSyncStore = createOfflineSyncStore();
