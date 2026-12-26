"use client";

import React from "react";
import type { ResearchOverviewV1Response, WeeklySparklinePointV1 } from "../../api/v1/types";
import styles from "./BehaviorDaily.module.css";

type DailyProps = {
  data: ResearchOverviewV1Response;
  onAnalyze: () => void;
  onDetails: () => void;
};

const percentage = (value: number) => Number((value * 100).toFixed(1)) + "%";
const count = (n?: number) => n == null ? "—" : n + " 次";

function WeeklyTrend({ points, end }: { points: WeeklySparklinePointV1[]; end: string }) {
  return (
    <figure className={styles.weekly}>
      <figcaption>
        <b>每週首次通過率</b>
        <span>截至 {end} · 按提交週統計</span>
      </figcaption>
      {points.some(({ value, n }) => value != null && n > 0) ? (
        <ol aria-label="週一開始，末週截至所選日期">
          {points.map(({ weekStart, value, n }) => {
            const valid = value != null && n > 0;
            const week = weekStart.slice(5).replace("-", "/");
            return (
              <li key={weekStart} aria-label={weekStart + " 起，" + (valid ? percentage(value) + "，已覆核 " + n + " 宗" : "無首次覆核")}>
                <b>{valid ? percentage(value) : "—"}</b>
                <div className={styles.track} aria-hidden="true">
                  {valid && <span style={{ "--rate": 100 * value + "%" } as React.CSSProperties} />}
                </div>
                <time dateTime={weekStart}>{week}</time>
                <small>{n} 宗</small>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.noWeeks}>尚無首次覆核結果。維修部確認或退回後，這裡會按週顯示通過率。</p>
      )}
    </figure>
  );
}

export default function BehaviorDaily({ data, onAnalyze, onDetails }: DailyProps) {
  const { dataHealth: health, officeIntake: office, northStarKpis: kpi } = data;
  const pass = kpi.firstPassYield;
  const hasReviews = pass.sampleSize > 0 && pass.currentValue != null;
  const empty = !health.totalEpisodes && !health.stepTime?.length && !office?.claims &&
    !office?.transfers && !office?.pendingFirstClaim && !office?.resubmissions && !hasReviews;
  const segments = health.stepTime?.find(row => row.role === "worker")?.segments;
  function active(role: string) {
    const row = health.stepTime?.find(item => item.role === role);
    if (!row?.segments) return "—";
    const mins = row.activeMs / 60_000;
    return (mins > 0 && mins < 0.1 ? "<0.1" : Number(mins.toFixed(1))) + " 分鐘";
  }
  return (
    <section className={styles.daily} data-testid="research-overview-panel" data-ui-state={empty ? "empty" : "ready"}>
      <div className={styles.summary}>
        <div className={styles.headline}>
          {empty ? (
            <>
              <h2>所選期間暫無服務單交接數據</h2>
              <p>可擴大日期範圍，或等候下一次提交。</p>
            </>
          ) : (
            <>
              <h2>所選期間首次通過率</h2>
              <strong>{hasReviews ? percentage(pass.currentValue!) : "—"}</strong>
              <p>{hasReviews ? "已覆核 " + pass.sampleSize + " 宗首次提交" : "尚無首次覆核結果"}</p>
              <p>補交、撤回及待覆核不計入。</p>
            </>
          )}
        </div>
        <WeeklyTrend points={pass.weeklySparkline} end={data.rangeTo} />
      </div>

      <article className={styles.handoff}>
        <header>
          <h2>兩端交接 · 共提交 {count(health.totalEpisodes)}</h2>
          <button type="button" onClick={onDetails}>查看交接明細</button>
        </header>
        <div className={styles.roles}>
          <section>
            <h3>維修人員</h3>
            <dl>
              <div><dt>填表計時</dt><dd>{segments == null ? "—" : segments + " 段"}</dd></div>
              <div><dt>退回後補交</dt><dd>{count(office?.resubmissions)}</dd></div>
              <div><dt>表單操作估計</dt><dd>{active("worker")}</dd></div>
            </dl>
          </section>
          <section>
            <h3>維修部</h3>
            <dl>
              <div><dt>領單</dt><dd>{count(office?.claims)}</dd></div>
              <div><dt>已覆核補交</dt><dd>{count(office?.reviewedReplies)}</dd></div>
              <div><dt>表單操作估計</dt><dd>{active("office")}</dd></div>
            </dl>
          </section>
        </div>
        <p>同一工單可提交多次。計時包含草稿，操作時間扣除靜置及背景時段。</p>
      </article>

      <div className={styles.next}>
        <div>
          <h3>填單時越費神，越容易被退回嗎？</h3>
          <p>另用研究樣本對照操作記錄、自評與首次覆核結果。</p>
        </div>
        <button type="button" onClick={onAnalyze}>分析研究樣本</button>
      </div>
    </section>
  );
}
