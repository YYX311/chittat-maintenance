# 學術研究中心 · 操作與部署 · Research lab operations and deployment

[中文](#中文) · [English](#english)

## 中文

適用於 first-review-observation-v2。以每宗新工單的首次提交及首次覆核為單位，研究現有自適應提示與首次退回的關聯。這是前瞻觀察設計。研究不改派工作，不提供員工排名。

## 三端操作

1. 研究管理員登入 /research，點「學術研究中心」開啟 /research/lab。按「研究方案」填寫課題、假設、起止與停止條件、審批或豁免參考編號及版本原因。請勿在文字欄填入人名、電話、工單內容或審批文件原文。匯出僅保留結構化設定。
2. 從草稿進入模擬驗證。按下文執行獨立測試，驗證配置及審批範圍，再由管理員確認。畫面中的確認是管理員記錄，系統不會代查機構審批。
3. 維修人員與覆核人員分別閱讀研究說明，勾選後自願加入。未加入可照常工作。在個人設定退出後停止收集，後續樣本排除相關記錄，既有鎖定快照保留。正式階段重新邀請。研究方案自由文字只供管理員查看，不放進新快照。
4. 維修人員照常填寫。若有核對項且當日第 4 張起，顯示已有核對卡，提供前往、確認、返回填寫。提交後可能抽到兩題，可略過。維修部照常領單、確認或退回。交接結果直接取自業務審計。研究端不需再輸入案例。
5. 試點按更新查看。正式觀察只看快照。在「研究檔案與匯出」建立副本或下載 ZIP。快照以香港時間顯示，切換到正式期會先保存試點副本並重新起算。切換前請等客戶端佇列清空，避免未送達的離線記錄遺漏。鎖定和歸檔不會刪除舊記錄。
6. MCDA 無快照時使用三組模擬值。選取鎖定快照後，至少啟用兩個有完整組別數值的指標，首次通過與退回互斥。WSM 和 TOPSIS 越高越好，CP 越低越好。權重敏感性每次改變一個權重，Dirichlet 模擬 5,000 次。觀察組結果只作描述，不作策略排名。儲存後可下載對應研究包。

## 樣本與變量

- 主結果為首次退回宗數除以首次已覆核宗數。先排除測試、重交、跨期、撤回或被替代、不符合條件，待覆核獨立計數。只計來源為維修人員且未刪除的業務工單。已知測試標記沿用 v1，請勿將模擬工單寫入正式資料庫。
- 主要節點是第一次符合核對條件的節點。未觸發與觸發但缺少展示證據分開，展示只表示元件已呈現。首個明確回應可能是前往、確認或主動離開。重載不視為離開。表單資料只記錄欄位代號及事件，不保存輸入值。統計不代表主觀閱讀或理解。
- RQ1 用首次退回，RQ2 用 Paas 心智努力 1–9，RQ3 用首個回應及延遲，RQ4 用修改、重填、攔截和時間，RQ5 探索疲勞 1–7 及任務複雜度，RQ6 比較觀察組矩陣。問卷按既有業務版本雜湊分流後再按客戶端抽樣，不能假設所有人都回答。缺失自評不剔除退回率樣本。
- 前台活躍估計、超過 30 秒的靜置與切換至背景分列。空白不等於休息，等待不等於人工。提交後疲勞與努力不作為提示前混雜因子。
- 共同支持按當日順序、項目數、核對項數、香港時間 17 時前後精確分格。兩組沒有重疊時只報描述統計。提交時段是近似值，正式推斷要評估臨界時段偏差。試點後才可設定模型門檻，未設定不做推斷。先驗分析計畫與功效評估需另行審查。
- 化名為快照內編號，不能跨快照追蹤個人。資料仍含提交日期、稀疏分組與行為序列，請限制存取，不要將正式匯出包上傳公開倉庫。

## 復現與部署

使用 Node.js、npm、Python 3.12 及 PostgreSQL。按 .env.example 配置隔離資料庫、登入及管理員身分。部署前設定 RESEARCH_PHASE=adaptive、LAB_BUILD_ID 為實際版本。先備份並在副本驗證遷移 040–042 和還原。用 npm ci、npm run db:migrate、npm run dev 啟動。不要連接生產資料庫執行模擬。 LAB_ENABLED=true, LAB_STAGE=pilot, LAB_CONTACT, LAB_RETENTION, LAB_BUILD_ID. LAB_COLLECTION_ENABLED=false → true （審批及預生產驗收後）

```sh
npm test
npm run typecheck
npm run build
npm run typecheck:cloudflare
npm run build:vinext
npm run test:lab
npm run test:lab:scale
python -m pip install -r analysis/requirements.txt
python -m unittest analysis.test_run
python -m analysis.run --input tmp/lab-simulation/300.zip --output results-300
```

瀏覽器驗收使用 Edge、臨時 PGlite 和隨機密碼。規模測試只寫 tmp/lab-simulation。正式重跑時將輸入換成下載的 ZIP，輸出目錄須為空。保留原始 ZIP、快照 SHA-256、版本與腳本。雜湊檢查用於偵測損壞，請另與研究台保存的完整值比對來源。正式推斷需要先鎖定模型門檻及通過識別檢查。樣本不足時不生成 Table4。

部署前閱讀 [測試與放行報告](research-lab-test-report.md)。若需回退，先停止觀察並保存快照，回退應用，保留新增表及歷史快照，禁止直接重設生產資料。

## English

For `first-review-observation-v2`, each observation pairs the first submission of a new work order with its first review. This prospective study examines associations between existing adaptive prompts and returns. It does not assign work or rank staff.

### Workflow across roles

1. From /research open /research/lab. Record the question, hypotheses, observation window, stopping criteria, approval or exemption reference and reason for revision. The export includes the exact plan text. Omit names, phone numbers, case details and original approval documents.
2. Move from draft to simulation. Run the isolated checks below and verify configuration and approval scope before administrator confirmation. The system does not check institutional approvals.
3. Workers and reviewers independently read the notice and opt in. Participation never gates work. Withdraw in account settings to stop collection and exclude records from future samples. Locked snapshots remain unchanged. Formal observation requires a new opt-in. Free-text protocol fields stay out of new snapshots.
4. Technicians complete normal forms. From the fourth order of the day, eligible checks offer navigation, confirmation or a return to editing. A sampled two-question survey may follow submission and can be skipped. Office staff claim, approve or return orders as usual. The business audit supplies outcomes automatically.
5. Refresh the pilot view for updates. Formal observation uses snapshots only. Create a copy or download a ZIP from the export screen. Times use Hong Kong time. Drain offline queues before switching stages. Starting formal observation saves the pilot separately and resets counts. Locking and archiving preserve history.
6. MCDA uses three synthetic alternatives without a snapshot. For observed groups select a locked snapshot and at least two complete criteria. Pass and return rates are mutually exclusive. Higher WSM and TOPSIS and lower CP are preferable. Inspect one-at-a-time sensitivity and 5,000 Dirichlet draws. Observations are descriptive only. Save a run to download its archive.

### Measures and interpretation

- Divide first returns by first reviews. Include undeleted technician orders only. Exclude tests, repeats, carryovers, withdrawn, superseded and ineligible submissions. Count pending reviews separately. The v1 test flags still apply. Keep simulations out of production.
- Use the first eligible check. Separate no trigger from missing display evidence. Rendering cannot establish comprehension. First responses include navigation, confirmation and deliberate exit. Reloads do not count as exits. Form events store field codes without input values.
- RQ1 covers first returns, RQ2 Paas effort (1–9), RQ3 response and latency, RQ4 edits, re-entry, validation and time, RQ5 fatigue (1–7) and complexity, RQ6 group matrices. Version-based hashing precedes client sampling. Missing ratings remain in the primary denominator.
- Separate estimated active time, foreground inactivity over 30 seconds and background time. Gaps cannot identify rest or labor. Post-submission ratings cannot serve as pre-prompt confounders.
- Match on daily order position, item and check counts, and submission before or after 17:00 Hong Kong time. Assess bias near the cutoff. Report descriptive statistics only without overlap or configured post-pilot thresholds. Review power and the prespecified analysis separately.
- Pseudonyms are snapshot-specific. Dates, rare groups and sequences can still identify people. Restrict access and never commit real exports.

### Reproduce and deploy
 LAB_ENABLED=true, LAB_STAGE=pilot, LAB_CONTACT, LAB_RETENTION, LAB_BUILD_ID. LAB_COLLECTION_ENABLED=false → true only after approval and staging acceptance.
Configure Node.js, npm, Python 3.12 and isolated PostgreSQL using `.env.example`. Set RESEARCH_PHASE=adaptive and LAB_BUILD_ID to the actual build identifier. Back up first and test migrations 040–042 and restoration on a copy. Run `npm ci`, `npm run db:migrate` and `npm run dev`. Never simulate against production.

```sh
npm test
npm run typecheck
npm run build
npm run typecheck:cloudflare
npm run build:vinext
npm run test:lab
npm run test:lab:scale
python -m pip install -r analysis/requirements.txt
python -m unittest analysis.test_run
python -m analysis.run --input tmp/lab-simulation/300.zip --output results-300
```

Browser tests use Edge, temporary PGlite and random passwords. Scale tests write to tmp/lab-simulation. For reproduction use the downloaded ZIP and an empty output directory. Retain the ZIP, SHA-256, release and scripts. Verify the full digest against the workspace. Inference requires locked thresholds and identification checks. Insufficient samples suppress Table4.

Read the [release report](research-lab-test-report.md#english). To roll back, stop observation, save a snapshot and revert the application while retaining added tables and historical snapshots. Never reset production data.
