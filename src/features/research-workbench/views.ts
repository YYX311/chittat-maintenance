// The order of the first twelve entries matches legacy /research/lab#1…#12 bookmarks.
export const views = [
  ["overview", "pilot", "研究總覽", "Research overview"],
  ["laboratory", "protocol", "研究方案", "Protocol"],
  ["laboratory", "quality", "樣本與數據品質", "Sample quality"],
  ["analysis", "effort", "認知負荷分析", "Cognitive load"],
  ["analysis", "interaction", "交互行為分析", "Interaction"],
  ["analysis", "prompts", "智能提示分析", "Prompts"],
  ["analysis", "orders", "工單品質分析", "Order quality"],
  ["analysis", "statistics", "統計分析", "Statistics"],
  ["analysis", "mcda", "MCDA 決策實驗室", "MCDA"],
  ["reports", "export", "研究檔案與匯出", "Export"],
  ["laboratory", "participants", "參與管理", "Participation"],
  ["reports", "health", "系統健康監測", "System health"],
  ["reports", "history", "歷史樣本與演示", "History and demo"],
  ["laboratory", "sampling", "實驗取樣", "Sampling"],
  ["laboratory", "calendar", "日期分析", "Calendar analysis"],
  ["overview", "business", "業務概覽", "Operations"],
] as const;

export function viewUrl(index: number) {
  const [tab, view] = views[index] ?? views[0];
  return "/research?tab=" + tab + "&view=" + view;
}
