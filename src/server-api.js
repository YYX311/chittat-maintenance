import { selectedWorkspaceRole, sessionToken, sessionFetch, setSessionToken, setWorkspaceRole } from "./session-fetch";

async function request(path, method = "GET", body, signal, extraHeaders) {
  const headers = {
    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    ...(extraHeaders || {}),
  };
  const response = await sessionFetch(path, {
    method, credentials: "same-origin", cache: "no-store",
    headers: Object.keys(headers).length ? headers : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  if (response.status === 304) return { unchanged: true, etag: response.headers.get("etag") };
  let payload;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok) {
    const error = new Error(payload?.error || "service-unavailable");
    error.status = response.status;
    error.missingFields = payload?.missingFields || [];
    throw error;
  }
  const etag = response.headers.get("etag");
  if (etag && payload && typeof payload === "object") Object.defineProperty(payload, "__etag", { value: etag, enumerable: false });
  return payload;
}

async function readWithRetry(path, extraHeaders) {
  const signal = AbortSignal.timeout(path === "/api/me" ? 10000 : 15000);
  const token = sessionToken();
  const role = selectedWorkspaceRole();
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    if (sessionToken() !== token || selectedWorkspaceRole() !== role) {
      throw new Error("session-changed");
    }
    try { return await request(path, "GET", undefined, signal, extraHeaders); }
    catch (error) {
      if (signal.aborted || ![502, 503, 504].includes(error.status) || attempt >= 2) throw error;
      const jitter = Math.floor(Math.random() * 150);
      await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1) + jitter));
    }
  }
}
let workspaceEtag = null;
export function resetWorkspaceCache() { workspaceEtag = null; }
// Hydration may mount the workspace more than once. Share only the pending
// lookup in this tab, never a resolved account or another session's request.
let pendingAccount;
export function currentAccount() {
  const token = sessionToken();
  const role = selectedWorkspaceRole();
  if (pendingAccount && pendingAccount.token === token && pendingAccount.role === role) {
    return pendingAccount.request;
  }
  const request = readWithRetry("/api/me").finally(() => {
    if (pendingAccount?.request === request) pendingAccount = undefined;
  });
  pendingAccount = { token, role, request };
  return request;
}
export async function workspace(options = {}) {
  const headers = options.conditional && workspaceEtag ? { "If-None-Match": workspaceEtag } : undefined;
  const data = await readWithRetry("/api/workspace", headers);
  if (data?.unchanged) return null;
  if (data?.__etag) workspaceEtag = data.__etag;
  return data;
}
export async function getCaseDetail(id, { review = false } = {}) {
  const suffix = review ? "?review=1" : "";
  return readWithRetry(`/api/cases/${encodeURIComponent(id)}${suffix}`);
}
export async function officeAssignmentDirectory() { return readWithRetry("/api/assignments"); }
export function claimNextOfficeCase() { return request("/api/assignments", "POST", {action:"claim-next"}); }
export async function assignOfficeCase(record, staffCode = "") {
  return request("/api/assignments", "POST", {
    action: "assign", caseId: record.id, serverVersion: record.serverVersion, staffCode,
  });
}
export async function staffDirectory() { return readWithRetry("/api/staff"); }
export async function signInPhone(phoneNumber, password) {
  const response = await fetch("/api/auth/sign-in/phone-number", { method:"POST", credentials:"omit",
    headers:{"Content-Type":"application/json"}, signal:AbortSignal.timeout(30000),
    body:JSON.stringify({phoneNumber,password,rememberMe:true}) });
  const token=response.headers.get("set-auth-token");
  if(!response.ok || !token)throw Object.assign(new Error(response.status>=500 || response.ok ? "service-unavailable" : "invalid-credentials"),{status:response.status});
  workspaceEtag = null;
  setWorkspaceRole(null);
  setSessionToken(token);
  return response.json();
}
export async function signOut() {
  workspaceEtag = null;
  try { await request("/api/auth/sign-out", "POST", {}); }
  finally {
    setSessionToken(null);
    setWorkspaceRole(null);
  }
}
export async function createCase(data) { return request("/api/cases", "POST", data); }
export async function createProject(data) { return request("/api/projects", "POST", data); }
export async function updateProject(data) { return request("/api/projects", "PATCH", data); }
export async function deleteProject(data) { return request("/api/projects", "DELETE", data); }
export async function importIndexWorkbook(file) {
  const form = new FormData();
  form.set("file", file);
  const response = await sessionFetch("/api/imports/index", { method: "POST", body: form });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "import-failed");
  return payload;
}
export async function saveCase(record) { return request(`/api/cases/${encodeURIComponent(record.id)}`, "PATCH", record); }
export async function uploadCasePhoto(caseId, file) {
  const form = new FormData();
  form.set("file", file);
  const response = await sessionFetch(`/api/cases/${encodeURIComponent(caseId)}/assets`, {
    method: "POST", credentials: "same-origin", body: form,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "upload-failed");
  return payload;
}
export async function generateCaseDocument(caseId, kind, revision) {
  return request(`/api/cases/${encodeURIComponent(caseId)}/documents`, "POST", { kind, revision });
}
export async function caseAction(record, action, payload = {}) {
  return request(`/api/cases/${encodeURIComponent(record.id)}/actions`, "POST", {
    action, serverVersion: record.serverVersion, payload,
  });
}

export async function updateTrash(action, records) { return request(`/api/trash/${action}`, "POST", {items: records.map(r=>({id:r.id,serverVersion:r.serverVersion}))}); }
