import type { Metadata } from "next";
import { ResearchCodingExportWorkbench } from "../../../src/features/research-events/ResearchCodingExportWorkbench";

export const metadata: Metadata = {
  title: "雙盲編碼與數據集匯出 · 研究工作台",
  robots: { index: false, follow: false },
};

export default function ResearchHandoverCodingExportPage() {
  return (
    <main style={{ maxWidth: 1120, margin: "0 auto", padding: "24px 16px" }}>
      <header style={{ marginBottom: 20 }}>
        <a
          href="/research"
          style={{
            fontSize: 13,
            color: "#1d4ed8",
            textDecoration: "none",
            display: "inline-block",
            marginBottom: 8,
          }}
        >
          ← 返回研究工作台
        </a>
        <h1 style={{ margin: "0 0 6px", fontSize: 22 }}>
          交接雙盲編碼與 AI 訓練數據集匯出
        </h1>
        <p style={{ margin: 0, fontSize: 14, color: "#475569" }}>
          標準化 OCEL 2.0 事件底座 · 人工-AI 一致性 Cohen&apos;s κ 核驗 · 脫敏數據集與 Datasheet 匯出
        </p>
      </header>
      <ResearchCodingExportWorkbench />
    </main>
  );
}
