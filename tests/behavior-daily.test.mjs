import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MOCK_RESEARCH_OVERVIEW_EMPTY_RESPONSE } from "../src/mocks/v1/workspaceMocks.ts";

// Node's renderer does not run Next's CSS Modules transform.
const hook = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith("/BehaviorDaily.module.css")) {
      return { format: "module", source: "export default {}", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
const { default: Daily } = await import("../src/features/research-workbench/BehaviorDaily.tsx");
hook.deregister();

function render(data) {
  return renderToStaticMarkup(React.createElement(Daily, { data, onDetails() {}, onAnalyze() {} }));
}

test("daily handoff keeps empty days separate from historical first reviews and does not infer a zero pass rate", () => {
  const data = structuredClone(MOCK_RESEARCH_OVERVIEW_EMPTY_RESPONSE);
  data.northStarKpis.firstPassYield.weeklySparkline = [
    { weekStart: "2026-10-12", value: 0, n: 3 },
    { weekStart: "2026-10-19", value: null, n: 0 },
  ];
  const html = render(data);
  assert.match(html, /data-ui-state="empty"/);
  assert.match(html, /所選期間暫無服務單交接數據/);
  assert.match(html, /2026-10-12 起，0%，已覆核 3 宗/);
  assert.match(html, /2026-10-19 起，無首次覆核/);
  assert.match(html, /查看因素分析/);
  assert.match(html, /查看交接明細/);
});

test("daily handoff uses first review denominator and counts only active segmented timing", () => {
  const data = structuredClone(MOCK_RESEARCH_OVERVIEW_EMPTY_RESPONSE);
  Object.assign(data.northStarKpis.firstPassYield, { sampleSize: 4, currentValue: 0.75 });
  data.dataHealth.totalEpisodes = 9;
  data.officeIntake = { claims: 5, resubmissions: 2, reviewedReplies: 1 };
  data.dataHealth.stepTime = [
    { role: "worker", activeMs: 90000, idleMs: 300000, hiddenMs: 600000, segments: 4, legacy: 7 },
    { role: "office", activeMs: 0, idleMs: 0, hiddenMs: 0, segments: 0, legacy: 4 },
  ];
  const html = render(data);
  assert.match(html, /75%/);
  assert.match(html, /已覆核 4 宗首次提交/);
  assert.match(html, /共提交 9 次/);
  assert.match(html, /退回後補交<\/dt><dd>2 次/);
  assert.match(html, /領單<\/dt><dd>5 次/);
  assert.match(html, /表單操作估計<\/dt><dd>1.5 分鐘/);
  assert.match(html, /表單操作估計<\/dt><dd>—/);
  assert.doesNotMatch(html, /16.5 分鐘|0 分鐘/);
});

test("business reviews separate passes, returns and repeat submissions without imputing research data", async()=>{
  const {default:Evidence}=await import("../src/features/research-workbench/HandoffEvidence.tsx");
  const data=structuredClone(MOCK_RESEARCH_OVERVIEW_EMPTY_RESPONSE);
  const html=training=>renderToStaticMarkup(React.createElement(Evidence,{data,training}));
  assert.match(html(false),/尚無首次覆核結果/);
  Object.assign(data.dataHealth,{totalEpisodes:10,firstReview:{passed:3,returned:1},officeCorrections:7});
  assert.match(html(false),/25%/);
  assert.match(html(false),/已覆核 4 宗/);
  assert.match(html(true),/已有覆核結果.*<strong>4</);
  assert.doesNotMatch(html(true),/設定|檢視|下載|未啟用/);
});
