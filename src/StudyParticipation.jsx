import React, { useState } from "react";

export function StudyParticipation({ probe, t, settings = false }) {
  const invitation = probe.config?.invitation;
  const [read, setRead] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (
    !invitation ||
    (!settings && (invitation.joined_at || invitation.left_at))
  )
    return null;

  async function choose(enabled) {
    setSaving(true);
    setFailed(false);
    try {
      await probe.participate(enabled);
      setRead(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="field-study-card"
      aria-label={t("研究參與", "Study participation")}
    >
      <h2>
        {invitation.joined_at
          ? t("已參與研究", "Enrolled in the study")
          : t("研究參與邀請", "Research invitation")}
      </h2>
      <p>
        {t(
          "我們研究智能核對提示與首次覆核的關係。參與完全自願，不影響開單、核對或覆核。",
          "We study how checklist prompts relate to first review. Taking part is voluntary and does not affect work orders, checklists or reviews.",
        )}
      </p>
      <p>
        {t(
          "僅作群體研究，不作個人考核。研究記錄操作及等待時間、修改次數、提示反應、首次覆核結果及自願回答的心智努力與疲勞評分。覆核人員只提供化名覆核代號。",
          "Group research only, never individual appraisal. We measure activity and waiting time, edits, checklist responses, first review outcomes and optional effort and fatigue ratings. Reviewers contribute a pseudonymous reviewer code.",
        )}
      </p>
      <p>
        {t(
          "不收集輸入原文、照片或定位。可隨時於「我的帳戶」退出，停止新增研究記錄並排除於後續快照。已鎖定快照與必要業務記錄保留。",
          "We exclude typed content, photos and location. Withdraw anytime under My account to stop new collection and exclude your records from future snapshots. Locked snapshots and necessary business records are retained.",
        )}
      </p>
      <p style={{ overflowWrap: "anywhere" }}>
        {t("研究負責人及聯絡方式", "Study lead and contact")} ·{" "}
        {invitation.contact}
        <br />
        {t("資料保存期限", "Retention")} · {invitation.retention}
        <br />
        {invitation.stage === "pilot"
          ? t("試點觀察", "Pilot")
          : t("正式觀察", "Formal observation")}{" "}
        · V{invitation.version} · {invitation.notice}
      </p>
      {!invitation.available && (
        <p>
          {t(
            "研究採集已暫停，仍可退出。",
            "Collection is paused. You can still withdraw.",
          )}
        </p>
      )}
      {!invitation.joined_at && (
        <label>
          <input
            type="checkbox"
            checked={read}
            disabled={saving}
            onChange={(event) => setRead(event.target.checked)}
          />
          {t("我已閱讀研究說明", "I have read the study information")}
        </label>
      )}
      <div className="probe-actions">
        {!invitation.joined_at && (
          <button
            type="button"
            disabled={!read || saving || !invitation.available}
            onClick={() => choose(true)}
          >
            {t("自願參與", "Join voluntarily")}
          </button>
        )}
        {!invitation.left_at && (
          <button type="button" disabled={saving} onClick={() => choose(false)}>
            {invitation.joined_at
              ? t("退出研究", "Withdraw from study")
              : t("暫不參與", "Not now")}
          </button>
        )}
      </div>
      {invitation.left_at && (
        <p role="status">
          {t("目前未參與研究。", "You are not participating.")}
        </p>
      )}
      {failed && (
        <p role="alert">
          {t(
            "尚未確認變更，請連線後重試。",
            "Change not confirmed. Please reconnect and retry.",
          )}
        </p>
      )}
    </section>
  );
}
