const PREFIX = "ct-emergency-drafts-v2:";

const storage = () => {
  try { return globalThis.localStorage; } catch { return null; }
};

const accountKey = (account) => PREFIX + String(account?.id || account?.email || "anonymous");

function readAccountDrafts(account) {
  const store = storage();
  if (!store || !account) return [];
  try {
    const key = accountKey(account);
    // One-time migration when the roster replaces numeric staff keys. Both
    // workspaces share the storage entry but retain independent drafts.
    if (/^CT-[a-f0-9]{8}$/.test(account.id) && /^\+852\d{8}$/.test(account.phone) && store.getItem(key) === null) {
      const legacy = PREFIX + account.phone.slice(-8);
      const previous = store.getItem(legacy);
      if (previous && Array.isArray(JSON.parse(previous))) {
        store.setItem(key,previous);
        store.removeItem(legacy);
      }
    }
    const parsed = JSON.parse(store.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed.filter(entry => entry?.record?.id) : [];
  } catch { return []; }
}

function draftMatchesWorkspace(entry, account) {
  if (!account.role) return true;
  const role = account.role === "worker" ? "worker" : "office";
  if (entry.workspace) return entry.workspace === role;
  if (entry.record.localOnly) {
    return (entry.record.source ?? (entry.record.status === "editing" ? "worker" : "office")) === role;
  }
  return role !== "worker" || entry.record.source !== "office";
}

export function readDraftCache(account) {
  return readAccountDrafts(account).filter(entry => draftMatchesWorkspace(entry, account));
}

export function cacheDraft(account, record, baseVersion) {
  const store = storage();
  if (!store || !account || !record?.id) return;
  const entries = readAccountDrafts(account).filter(entry => entry.record.id !== record.id || !draftMatchesWorkspace(entry, account));
  const workspace = account.role ? (account.role === "worker" ? "worker" : "office") : undefined;
  entries.push({ savedAt: new Date().toISOString(), baseVersion, record, workspace });
  try { store.setItem(accountKey(account), JSON.stringify(entries)); } catch {}
}

export function clearDraftCache(account, recordId) {
  const store = storage();
  if (!store || !account) return;
  const entries = readAccountDrafts(account).filter(entry => entry.record.id !== recordId || !draftMatchesWorkspace(entry, account));
  try {
    if (entries.length) store.setItem(accountKey(account), JSON.stringify(entries));
    else store.removeItem(accountKey(account));
  } catch {}
}

export function mergeDraftCache(workspace, account) {
  const cached = readDraftCache(account);
  const recovered = [];
  const byId = new Map(cached.map(entry => [entry.record.id, entry]));
  const records = workspace.records.map(serverRecord => {
    const entry = byId.get(serverRecord.id);
    if (!entry || serverRecord.deletedAt || !["editing", "draft", "needsInfo", "revision"].includes(serverRecord.status)) return serverRecord;
    if (Number(entry.baseVersion) !== Number(serverRecord.serverVersion)) return serverRecord;
    const record = { ...serverRecord, ...entry.record, serverVersion: serverRecord.serverVersion };
    recovered.push(record);
    return record;
  });
  for (const entry of cached) {
    if (entry.record.localOnly && !records.some(r=>r.id===entry.record.id)) {
      records.unshift(entry.record); recovered.push(entry.record);
    }
  }
  return { workspace: { ...workspace, records }, recovered };
}
