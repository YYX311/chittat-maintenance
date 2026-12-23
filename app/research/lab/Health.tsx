"use client";
import { useEffect, useState } from "react";
import type { Sample } from "../../../lib/v1/lab-data";
import type { checks, health } from "../../../lib/v1/lab-health";
import { read } from "./lab-api";
export default function Health({
  sample,
  en,
  participation,
}: {
  sample: (Sample & { checks?: ReturnType<typeof checks> }) | null;
  en: boolean;
  participation: boolean;
}) {
  const [state, set] = useState<Awaited<ReturnType<typeof health>>>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    read("health")
      .then(set)
      .catch(() => fail(true));
  }, []);
  const t = (a: string, b: string) => (en ? b : a);
  if (failed)
    return (
      <p role="alert">{t("監測資料暫不可用", "Monitoring unavailable")}</p>
    );
  if (!state) return <p>…</p>;
  const c = sample?.checks;
  const entries = participation
    ? [
        [t("在職名冊", "Active roster"), state.roster],
        [t("本階段參與", "Joined"), state.joined],
        [t("暫不參與", "Declined"), state.declined],
        [t("已退出", "Withdrawn"), state.withdrawn],
      ]
    : [
        [t("版本", "Build"), state.build],
        [t("採集開關", "Collection switch"), state.collection ? "ON" : "OFF"],
        [t("延遲逾 24 小時", "Received >24h late"), state.delayed],
        [t("參與異常", "Consent exceptions"), state.unauthorized],
      ];
  const alerts: Record<string, string> = {
    display: "展示狀態缺失超過 5%",
    response: "問卷回應低於 50%",
    time: "操作時間缺失超過 20%",
    overlap: "無共同支持，僅作描述分析",
    sequence: "工單次序不一致",
  };
  return (
    <>
      <p>
        {t("以下為目前階段的即時匯總", "Current stage · live counts")} ·{" "}
        {state.stage}
      </p>
      <div className="numbers">
        {entries.map(([key, value]) => (
          <article key={key}>
            {key}
            <strong style={{ overflowWrap: "anywhere" }}>{value}</strong>
          </article>
        ))}
      </div>
      {participation ? (
        <article>
          <h3>{t("自願參與 · 僅顯示合計", "Voluntary · totals only")}</h3>
          <p>
            {t("名冊覆蓋率", "Roster coverage")}{" "}
            {state.roster
              ? ((state.joined * 100) / state.roster).toFixed(1) + "%"
              : "—"}{" "}
            · voluntary-v1
          </p>
          <p>
            {t(
              "本人可在個人設定加入或退出。研究員不能代為同意。退出後停止收集，未鎖定樣本會排除相關記錄。",
              "Participants manage their own choice in settings. Withdrawal ends collection and excludes records from future samples.",
            )}
          </p>
        </article>
      ) : (
        <>
          {(state.unauthorized > 0 || state.delayed > 0) && (
            <p role="alert">
              {t(
                "請核查事件延遲及參與狀態，發現越權時立即暫停採集。",
                "Check delayed events and participation. Pause collection for unauthorized events.",
              )}
            </p>
          )}
          {c && sample && (
            <article>
              <h3>
                {t("所選樣本", "Selected sample")} · {sample.cutoff}
              </h3>
              <p>
                {t("樣本守恆", "Flow")} {c.balanced ? "✓" : "✗"} ·{" "}
                {t("重複", "Duplicate")} {c.duplicate} ·{" "}
                {t("展示未知", "Unknown displays")} {c.unknown} ·{" "}
                {t("離線", "Offline")} {c.offline} ·{" "}
                {t("次序偏差", "Order mismatches")} {c.mismatched}
              </p>
              {c.alerts.map(
                (a) =>
                  a && (
                    <p role="alert" key={a}>
                      {en
                        ? (
                            {
                              display: "Display missing >5%",
                              response: "Response <50%",
                              time: "Missing duration >20%",
                              overlap: "No overlap. Descriptive only.",
                              sequence: "Order mismatch",
                            } as Record<string, string>
                          )[a]
                        : alerts[a]}
                    </p>
                  ),
              )}
              <small>
                {t(
                  "比例預警由分母達 20 起啟用。延遲僅計已送達事件。",
                  "Rate alerts require 20 observations. Delay counts received events only.",
                )}
              </small>
            </article>
          )}
        </>
      )}
    </>
  );
}
