import { sessionFetch } from "../../../src/session-fetch";
const api = "/api/v1/research/lab/";
export async function read(path: string, data?: unknown, file?: string) {
  const r = await sessionFetch(
    api + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  if (!r.ok) throw Error((await r.json()).message || "請登入研究工作台");
  if (!file) return r.json();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
