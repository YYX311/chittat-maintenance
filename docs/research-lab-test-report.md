# 研究中心上線前測試報告 · Pre-release test report

[中文](#中文) · [English](#english)

## 中文

### V1 發布分支更新

以下 RC 記錄為歷史基線。V1 改為雙方自願加入。已通過隔離 Chromium 工人勾選、加入、退出、退回、鎖定、資料包、12 頁窄屏及 MCDA 測試。3 萬張模擬單中預期及實算退回均為 6,000。演算法以獨立 Python 實作核對，沒有共同支持時停止推斷。兩次隔離混合負載冒煙測試中讀取 P95 分別為 280 和 1,822 毫秒，後者超過目標。仍須完成全套瀏覽器回歸、實機弱網、預生產 PostgreSQL 備份還原、30 分鐘壓測與研究審批。未放行真實採集。

### 歷史 RC 驗證


**結論：可以協作審閱，暫緩正式部署及實地取樣。**

2026-12-22 · 基線 main@d12a002 · 候選程式 1479c56 · 隔離環境 Windows、Edge、Next.js、PGlite、Python 3.12。未改動 Cloudflare、正式資料庫或原 MCDA 工具。所有例子使用合成工單，不能當作實地結果。

## 放行表

| 驗收範圍 | 結果 | 解讀 |
|---|---|---|
| npm test | 227 / 227 | 包含新增觀察、缺失、守恆、匯出校驗及矩陣測試 |
| TypeScript、Next 正式構建 | 通過 | 包含 /research/lab 及新 API |
| Cloudflare 類型與 Vinext 構建 | 通過 | 有超過 500 kB 分塊警告，未做線上壓測 |
| 新增三端 Playwright | 1 / 1 | 最終一次 14.9 秒，使用獨立資料庫及 adaptive 配置 |
| 原系統瀏覽器全套 | 首輪 26 / 58 | 6.5 分鐘，32 項失敗。下列獨立複測不能替代整套重跑 |
| 原系統失敗項複測 | 14 項取得通過證據 | 尚有 18 項未有通過證據，未歸因於單一版本 |
| 離線分析測試 | 3 / 3 | 相同輸入結果逐位元一致、竄改拒絕、門檻保護 |
| MCDA 原版讀取及計算 | CSV 與 Excel 通過 | 原版 d59076d，輸出值相同，未驗證所有評價算法 |

![模擬數據。刷新後從同一快照渲染的回應分布與提示漏斗](lab-smoke.png)

## 核心證據

- 新資料庫從 001 遷移至 038。未登入查詢回傳 401，普通員工讀取研究快照回傳 403，維修部無法代師傅建立決策。未核對啟用條件時不能開始試點。
- 初始測試送出 4 宗，2 宗首次退回、1 宗待覆核、1 宗測試。分母為 2，退回率 2/2。符合資格已展示 1 宗、未展示 1 宗。無問卷時 effort 為空。重送同一事件批次第二次寫入 0 筆。
- 另以瀏覽器實際打開師傅核對卡，重新載入、確認提交、維修部領單，再由覆核接口退回。修正重新載入被當成主動離開的錯誤。現在只計一個決策、一個展示，首次回應是確認。阻斷研究配置請求後仍能完成業務提交。
- 試點鎖定後撤出，實時觀察不再計入，既有快照仍有原先兩宗。轉正式期後不自動混入試點。檢查匯出快照不包含測試地址及測試電話，未對所有自由文字作全面匿名性驗證。
- 修正圖表受全域 SVG 尺寸影響而留白。測試檢查實際尺寸、漏斗文字、390 px 視窗十個分頁橫向溢出。仍須實機驗證 iOS、Android、PWA 與弱網恢復。
- 修正維修部折扣超過小計仍能向前進入下一步。測試改以確認區域定位同名按鈕，核實折扣儲存及 INDEX 金額。

## 原系統回歸追蹤

初跑使用同一臨時庫，部分用例假定庫內沒有其他事件。例如時段測試期望 5,000 ms，混跑讀到 16,673 ms。單獨重建資料庫後符合預期。下列為逐批測試結果，並非最終版本一次通過的比例。

| 獨立複測取得通過 | 數量 |
|---|---:|
| 折扣與 INDEX、時段切換、員工自動記錄 | 3 |
| 員工管理、維修部批次退回 | 2 |
| 雙端權限、登入選擇、任務版面、領單轉交 | 4 |
| 網關重試、欄位校驗順序、觸摸與鍵盤焦點 | 5 |

| 仍需處理 | 數量 | 下一步 |
|---|---:|---|
| workflows.spec.ts | 8 | 原測試第 6、126（兩端）、263、290、307、372、458 行。檢查跨端修改、空單退出、會話、PDF、批量操作、補交及地點保留。分批 16 秒限時複測亦未通過，先重跑標準限時，再逐項辨別產品與腳本問題 |
| recovery、research-report、research-v2 第 4 和 65 行、research、study-collection | 6 | 舊測試依賴舊工作台標題、ABAB 或報告入口。需核對歷史功能保留要求，不能直接刪除斷言 |
| service-dates、startup-recovery、ui-polish、worker-navigation | 4 | 跟進退回備註、登入恢復、樣式、任務卡文字。卡片預期「維修部處理中」，實際「待維修部覆核」，需確認狀態語意 |

## 模擬與可重現性

| 工單 | 預設及實算首次退回 | 聚合 ms | 打包 ms | ZIP bytes |
|---:|---:|---:|---:|---:|
| 30 | 6 | 4 | 38 | 15,867 |
| 300 | 60 | 3 | 27 | 29,722 |
| 3,000 | 600 | 38 | 96 | 162,178 |
| 30,000 | 6,000 | 325 | 943 | 1,485,926 |

單次本機記憶體聚合與壓縮，時間不包含資料庫、網路或瀏覽器。設定每五宗退回一宗及每三宗缺一份自評，以程式斷言核對。用 Python 逐包讀取，四組共同支持均為零，全部停止推斷。重跑 30 宗樣本的表格、圖片及分析紀錄一致。300 宗矩陣經原版 read_problem、weighted_sum 讀取及計算，兩種格式得分均為 [1, 0]，僅驗證交換格式。

## 放行前待辦

1. 清理以上 18 項未通過的驗收問題，隔離資料、重跑全套，另驗證真實 PostgreSQL 的增量遷移、還原、併發及高負載快照。完整包目前在記憶體生成，須實測 Cloudflare 的記憶體及 CPU 限額。
2. 資料收集採階段名冊自動納入。正式使用前核對通知、審批或豁免與撤出安排。另驗證期中新員工、雙設備同時提交、跨日順序、離線佇列及用戶端時鐘偏差。分析不將停頓判為休息、疲勞或工作能力。
3. 實測可核對項來源及每日第 4 張的覆蓋率。觀察 2–4 週後再決定正式門檻。確定性觸發可能令兩組完全不重疊，增加工單量未必解決。此時應報描述結果，不能宣稱提示降低退回率。
4. 尚未用可識別的正式資料驗證完整 GEE、覆核人敏感性與聚類 Bootstrap。離線圖表屬分析初稿，未作期刊終稿驗收。詳見[操作與復現步驟](research-lab.md)。

## English

### V1 release branch update

The RC evidence below is historical. V1 requires independent opt-in. Isolated Chromium covered joining, withdrawal, return, locking, export, 12 narrow layouts and MCDA. The 30,000-order synthetic sample reproduced 6,000 returns. Independent Python checks covered scoring and suppression without overlap. Two isolated smoke runs measured read P95 at 280 and 1,822 ms. The latter missed target. Full browser regression, physical devices on weak networks, staging PostgreSQL backup and restore, 30-minute load and research approval remain open. No live collection clearance.

### Historical RC evidence


**Ready for collaborative review. Hold deployment and field sampling.**

22 December 2026 · main@d12a002 · candidate 1479c56 · isolated Windows, Edge, Next.js, PGlite and Python 3.12. Cloudflare, production data and the original MCDA tool were unchanged. All work orders were synthetic.

### Results

| Check | Outcome | Scope |
|---|---|---|
| npm test | 227/227 | Observation, missingness, reconciliation, export integrity and matrices |
| TypeScript and Next production build | Passed | Lab route and API |
| Cloudflare types and Vinext | Passed | Chunks above 500 kB, no live load test |
| New three-role Playwright test | 1/1 | 14.9 seconds on final run, isolated database and adaptive settings |
| Existing browser suite | 26/58 initially | 6.5 minutes, 32 failures |
| Isolated reruns | 14 additional passes | 18 unresolved. No clean full rerun |
| Offline analysis | 3/3 | Bitwise reproducibility, tamper rejection, threshold checks |
| Original MCDA d59076d | CSV and Excel passed | Matching scores, limited algorithm coverage |

![Synthetic snapshot response distribution and prompt funnel](lab-smoke.png)

### Evidence

- Fresh migrations 001–038 succeeded. Anonymous requests returned 401 and ordinary staff received 403 for snapshots. Office users could not submit technician decisions. Pilot activation required prerequisite checks.
- Four submissions produced two first returns, one pending order and one test. The rate was 2/2. One eligible prompt was shown and one was not. Missing effort stayed null. Replaying events inserted zero rows.
- The technician opened a check card, reloaded and confirmed. The office claimed the order and the review API returned it. After the reload fix the system counted one decision, one display and confirmation as the first response. Blocking research configuration did not prevent submission.
- Withdrawal changed live counts while the locked pilot retained two records. Formal observation excluded pilot data. Exports omitted test addresses and phone numbers. Free text still requires privacy review.
- The SVG sizing fix restored charts. Tests checked dimensions, funnel labels and overflow across ten tabs at 390 px. Real phones, PWA and network recovery still need testing.
- The office editor now prevents discounts above subtotal. Tests scoped duplicate buttons to the confirmation area and checked saved discounts and INDEX totals.

### Browser regressions

Shared temporary data affected some tests. One timing check observed 16,673 ms instead of 5,000 ms and passed on a fresh database. Separate passes covered discounts, periods and recording (3), staff and bulk returns (2), roles, login, layout and transfer (4), retries, validation and focus (5).

| Outstanding | Count | Next check |
|---|---:|---|
| workflows.spec.ts | 8 | Lines 6, 126 (both roles), 263, 290, 307, 372 and 458. Repeat with normal timeouts after unsuccessful 16-second runs. Check edits, empty exits, sessions, PDFs, bulk actions, resubmission and location retention |
| recovery, research-report, research-v2 lines 4 and 65, research, study-collection | 6 | Confirm legacy titles, ABAB and report entry requirements before changing assertions |
| service-dates, startup-recovery, ui-polish, worker-navigation | 4 | Review notes, recovery, styling and processing versus awaiting review labels |

### Synthetic scaling

| Orders | Expected and observed returns | Aggregate ms | ZIP ms | ZIP bytes |
|---:|---:|---:|---:|---:|
| 30 | 6 | 4 | 38 | 15,867 |
| 300 | 60 | 3 | 27 | 29,722 |
| 3,000 | 600 | 38 | 96 | 162,178 |
| 30,000 | 6,000 | 325 | 943 | 1,485,926 |

One in-memory run excluded database, network and browser time. Assertions checked one return in five and one missing rating in three. Python found zero common support in every group and stopped inference. Tables, plots and logs reproduced for 30 orders. Original read_problem and weighted_sum produced [1, 0] in both formats for 300 orders. This checks interchange only.

### Before release

1. Resolve the 18 cases and rerun the entire isolated suite. Verify incremental PostgreSQL migrations, restore, concurrency, snapshot load and Cloudflare memory and CPU limits for in-memory packaging.
2. Check roster notification, approvals or exemptions and withdrawal. Test new hires, concurrent devices, midnight boundaries, offline queues and clock drift. Never interpret pauses as rest, fatigue or ability.
3. Measure coverage of eligible checks and the fourth-order trigger for 2–4 weeks before setting thresholds. Deterministic exposure can prevent overlap regardless of sample size. Without overlap report descriptive results only.
4. GEE, reviewer sensitivity and cluster bootstrap still require suitable formal data. Figures remain drafts. See [reproduction steps](research-lab.md#english).
