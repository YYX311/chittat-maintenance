// The order of the first twelve entries matches legacy /research/lab#1…#12 bookmarks.
export const views = [
  ["overview", "pilot", "樣本摘要", "Research overview"],
  ["laboratory", "protocol", "研究方案", "Protocol"],
  ["laboratory", "quality", "樣本與數據品質", "Sample quality"],
  ["analysis", "effort", "費力與疲勞分布", "Cognitive load"],
  ["analysis", "interaction", "交互行為分析", "Interaction"],
  ["analysis", "prompts", "智能提示分析", "Prompts"],
  ["analysis", "orders", "工單品質分析", "Order quality"],
  ["analysis", "statistics", "行為與交接負擔", "Behavior and handoff burden"],
  ["analysis", "mcda", "進階權重與敏感度", "Sensitivity analysis"],
  ["reports", "export", "研究檔案與匯出", "Export"],
  ["laboratory", "participants", "參與管理", "Participation"],
  ["reports", "health", "系統健康監測", "System health"],
  ["reports", "history", "舊版樣本與演示", "History and demo"],
  ["laboratory", "sampling", "實驗取樣", "Sampling"],
  ["laboratory", "calendar", "日期分析", "Calendar analysis"],
  ["overview", "business", "業務概覽", "Operations"],
  ["overview","daily","日常交接","Daily handoffs"],
  ["reports","training","AI 訓練資料","AI training data"],
  ["analysis","statistics-detail","統計依據","Statistical detail"],
  ["processMap","flow","流程路徑","Process paths"],
  ["codings","coding","事件標註與匯出","Coding and exports"],
] as const;

export const sections = {
  overview:[16,15,19,14],
  analysis:[7,0,2,3,4,5,6,18,8],
  reports:[17,9,20,12],
  laboratory:[1,10,11,13]
} as const;

export function sectionFor(index:number):keyof typeof sections {
  for(const key of Object.keys(sections) as (keyof typeof sections)[]){
    if((sections[key] as readonly number[]).includes(index))return key;
  }
  return "overview";
}

export function viewUrl(index: number) {
  const [tab, view] = views[index] ?? views[0];
  return "/research?tab=" + tab + "&view=" + view;
}
