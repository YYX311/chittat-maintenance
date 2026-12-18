"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { normalizeLoginPhone } from "../../src/phone";
import { signInPhone, signOut } from "../../src/server-api";
import { sessionFetch, sessionToken } from "../../src/session-fetch";
import styles from "./staff-admin.module.css";

type Role = "worker" | "office";
type Employee = {staffCode:string; name:string; phone:string; role:Role; active:boolean};
type Action = "set-role" | "set-active" | "reset-password";
const roleNames:Record<Role,string> = {worker:"維修人員",office:"維修部"};
const endpoint = "/api/admin/staff";

async function directory():Promise<Employee[]> {
  const response = await sessionFetch(endpoint);
  if (!response.ok) throw new Error(response.status === 403 ? "forbidden" : "unavailable");
  return (await response.json()).employees;
}

export default function StaffAdminPage() {
  const [employees,setEmployees] = useState<Employee[]|null>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [creating,setCreating] = useState(false);
  const [selected,setSelected] = useState<{employee:Employee;action:Action}|null>(null);
  const actionHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { actionHeading.current?.focus(); }, [creating, selected]);

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        if (sessionToken()) {
          const records = await directory();
          if (current) setEmployees(records);
        }
      } catch (error) {
        if (current && (error as Error).message !== "forbidden") setError("未能讀取帳戶，請重試。");
      } finally { if (current) setLoading(false); }
    }
    void load();
    return () => { current = false; };
  }, []);

  async function login(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await signInPhone(normalizeLoginPhone(form.get("phone")), String(form.get("password")));
      setEmployees(await directory());
    } catch {
      setError("登入失敗。請確認手機號碼、密碼及員工管理權限。");
    } finally { setBusy(false); }
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form);
    const operation = selected;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const body = operation
        ? {staffCode:operation.employee.staffCode, action:operation.action,
            ...values, ...(operation.action === "set-active" ? {active:!operation.employee.active} : {})}
        : values;
      const result = await sessionFetch(endpoint, {
        method:operation ? "PATCH" : "POST",
        headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
      });
      if (result.status === 403) {
        setEmployees(null);
        throw new Error("員工管理權限已失效，請重新登入。");
      }
      if (result.status === 409) throw new Error("手機號碼或員工編號已存在。");
      if (result.status === 400) throw new Error("請核對手機號碼、員工資料及密碼長度。");
      if (!result.ok) throw new Error("未能儲存，請重試。");
      setSelected(null);
      setCreating(false);
      setNotice(operation?.action === "reset-password" ? "密碼已重設，舊登入已登出。" : "已儲存。");
      setEmployees(await directory());
    } catch (error) {
      setError((error as Error).message || "未能儲存，請重試。");
    } finally { setBusy(false); }
  }

  function choose(employee:Employee, action:Action) {
    setCreating(false);
    setSelected({employee,action});
    setError("");
    setNotice("");
  }

  if (loading) return <main className={styles.page}><p role="status">載入員工管理…</p></main>;
  if (!employees) return (
    <main className={styles.page}>
      <section className={styles.login}>
        <h1>員工管理員登入</h1>
        <form onSubmit={login} className={styles.form}>
          <label>手機號碼<input name="phone" type="tel" autoComplete="username" required /></label>
          <label>密碼<input name="password" type="password" autoComplete="current-password" required /></label>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <button className={styles.primary} disabled={busy}>{busy ? "正在登入…" : "登入"}</button>
        </form>
        <p><a href="/?screen=login&switchAccount=1">返回員工登入</a></p>
        <details><summary>忘記管理員密碼</summary><p>請聯絡負責部署系統的人員重設管理員密碼。</p></details>
      </section>
    </main>
  );

  const selectedTitle = selected?.action === "set-role" ? "變更權限" : selected?.action === "reset-password" ? "重設密碼" : selected?.employee.active ? "停用帳戶" : "重新啟用";
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>員工管理</h1>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => {setCreating(true);setSelected(null);setError("");setNotice("");}}>新增員工</button>
          <button type="button" disabled={busy} onClick={async () => {
            try { await signOut(); } catch { /* The tab session is cleared by signOut. */ }
            setEmployees(null);setCreating(false);setSelected(null);setError("");setNotice("");
          }}>登出</button>
        </div>
      </header>
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {(creating || selected) && (
        <section className={styles.panel} aria-labelledby="staff-action-title" key={selected ? selected.employee.staffCode+selected.action : "create"}>
          <h2 id="staff-action-title" ref={actionHeading} tabIndex={-1}>{creating ? "新增員工" : selectedTitle + " · " + selected!.employee.name}</h2>
          <form className={styles.form} onSubmit={save}>
            {creating && <>
              <label>員工編號<input name="staffCode" maxLength={40} required /></label>
              <label>姓名<input name="name" maxLength={100} required /></label>
              <label>手機號碼<input name="phone" type="tel" maxLength={40} required /></label>
            </>}
            {(creating || selected?.action === "set-role") && (
              <label>角色<select name="role" defaultValue={selected?.employee.role || "worker"}>
                <option value="worker">{roleNames.worker}</option>
                <option value="office">{roleNames.office}</option>
              </select></label>
            )}
            {(creating || selected?.action === "reset-password") && (
              <label>新密碼（至少 12 字元）<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
            )}
            {selected?.action === "set-active" && selected.employee.active && <p>員工將無法登入。已有工單會保留。</p>}
            <div className={styles.actions}>
              <button className={styles.primary} disabled={busy}>{busy ? "儲存中…" : creating || selected?.action !== "set-active" ? "儲存" : selectedTitle}</button>
              <button type="button" disabled={busy} onClick={() => {setCreating(false);setSelected(null);setError("");}}>取消</button>
            </div>
          </form>
        </section>
      )}
      <section className={styles.panel} aria-label="員工名單">
        <h2>員工名單</h2>
        {!employees.length && <p>暫無員工。</p>}
        <ul className={styles.list}>
          {employees.map(employee => (
            <li key={employee.staffCode} className={styles.employee}>
              <div><strong>{employee.name}</strong><p>{employee.staffCode} · {employee.phone}</p></div>
              <div>{roleNames[employee.role]} <span className={employee.active ? styles.active : styles.inactive}>{employee.active ? "已啟用" : "已停用"}</span></div>
              <div className={styles.actions}>
                <button aria-label={employee.name+" 變更權限"} disabled={busy} onClick={() => choose(employee,"set-role")}>變更權限</button>
                <button aria-label={employee.name+" 重設密碼"} disabled={busy} onClick={() => choose(employee,"reset-password")}>重設密碼</button>
                <button aria-label={employee.name+(employee.active?" 停用帳戶":" 重新啟用")} disabled={busy} onClick={() => choose(employee,"set-active")}>{employee.active ? "停用" : "重新啟用"}</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
