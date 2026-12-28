# 高陞機電維修系統 · Chit Tat Maintenance System

[中文](#中文) · [English](#english)

## 中文

### v1.3.0 交接負擔與每日自評

- 師傅登出時可回答「今天填寫維修單有多費力？」。1 分很輕鬆，5 分很費力，可直接略過。每人每個香港日最多一份。
- 在「因素分析」比較退回和代改。切換三套 MCDA 權重，查看哪些欄位值得優先改善，再按日對照自評。可下載[兩份可重算的 CSV](docs/behavior-prototype.md#中文)。
- 自評按日彙總，完整一天至少 3 份才顯示均值。當天評分不會成為工單標籤或個人考核。

### v1.2.0 交接研究工作台

- **行為觀察**、**因素分析**、**AI 訓練資料**共用香港日期，預設近 30 天，排除已標記的測試工單。舊版詳情連結提供回到主頁的按鈕。
- 首次通過與退回各計一次。補交和維修部修正另計。業務數據自動更新，不必建立研究或調整取樣設定。
- 研究樣本另列版本和截點。心理自評只來自實際填答，訓練候選檔仍需符合研究條件的鎖定快照。沒有可用樣本時只顯示業務統計。
- 兩個業務端的帳戶頁統一顯示姓名、角色與操作選單。


[交接行為研究原型 v1.1](docs/behavior-prototype.md#中文) 將日常交接、操作與感受的配對分析、首次退回預測資料串連起來。

公开协作源码基于脱敏版本 `a317659`。参阅[研究采样说明](docs/research-sampling.md)。定时快照仅保留为 [配置示例](docs/research-snapshot.yml.example)。请勿提交员工资料、密钥或生产数据。

面向維修人員及維修部的响应式 Web 系统。首版覆盖现场提交、维修部覆核与退回、12 栏 INDEX、报价及发票版本，以及受权限保护的照片和正式 PDF。

## 本地运行

需要 Node.js 24 和 PostgreSQL 16 或以上版本。

```powershell
Copy-Item .env.example .env.local
npm ci
$env:DATABASE_URL = "postgres://maintenance:password@localhost:5432/maintenance"
npm run db:migrate
npm run dev
```

在 `.env.local` 中生成一个至少 32 字符的 `BETTER_AUTH_SECRET`。本地开发默认将私人附件写入 `.data/assets`；生产环境必须使用 S3 兼容的私人对象存储。

## 建立员工账号

系统不开放自行注册。管理员在部署环境中运行以下命令预先开通员工；命令会以隐藏输入方式读取密码。

```powershell
npm run staff:provision -- --phone +85291234567 --name "維修員" --staff-code W001 --role worker
npm run staff:provision -- --phone +85292345678 --name "維修部" --staff-code O001 --role office
```

角色可用 `worker`、`office` 或 `manager`。维修人员只能访问自己创建的任务；维修部可覆核、定价和签发；经理另外可查看员工清单。

## 同时验收两个角色

同一浏览器的普通窗口会共享登录 Cookie，所以两个普通标签页不能保持不同身份。需要同时查看维修人员与维修部的信息流转时，用一个普通窗口和一个无痕／InPrivate 窗口打开同一个地址：

- 普通窗口：<http://localhost:3000>，登录维修部账号
- 无痕／InPrivate 窗口：<http://localhost:3000>，登录维修人员账号

两个窗口拥有独立的 Cookie，可以同时刷新并观察任务提交、覆核、退回和重提。正式使用时，每名员工在自己的设备或浏览器中登录。

## 验证

```powershell
npm test
npm run typecheck
npm run build
npm audit
```

生产配置、容器启动、备份恢复及验收步骤见 [DEPLOYMENT.md](./DEPLOYMENT.md)。

### 員工帳戶管理

套用資料庫遷移後，由有資料庫權限的維護人員建立獨立員工管理員。以下手機號碼為本機例子，正式環境請使用指定管理員的號碼。

```powershell
npm run staff:provision -- --phone +85290000000 --name "員工管理員" --staff-code ADMIN01 --role staff_admin
```

由員工登入頁的「員工管理員登入」開啟管理頁。維修員或維修部忘記密碼時，管理員可設定新密碼，系統會登出該帳戶的舊會話。若管理員忘記密碼，由有資料庫權限的人員執行：

```powershell
npm run staff:provision -- --phone +85290000000 --reset-admin-password yes
```

## English

### v1.3.0 Handoff burden and daily effort

- At sign-out a technician may answer one question about the effort of filling in service forms today. The scale runs from 1 (very easy) to 5 (very demanding). Skipping is allowed. One response per worker per Hong Kong day.
- In Factors, compare returns and office edits using three MCDA weight profiles, then compare the daily scores with reported effort. [Two CSV exports](docs/behavior-prototype.md#english) support independent calculation.
- Daily means require a completed day with at least three responses. Ratings stay out of individual appraisals and order labels.

### v1.2.0 Handoff research workspace

- **Behavior observation**, **Factor analysis** and **AI training data** share Hong Kong dates. The default interval is 30 days and excludes marked test orders. Old detail links include a way back.
- First passes and returns are separate from repeat submissions and office corrections. Business totals refresh automatically without study setup.
- Research samples retain a separate version and cutoff. Ratings require actual responses. Candidate files require eligible frozen research snapshots. With no sample the workspace shows operational counts only.
- Both business roles share a compact account page with identity, role and actions.


Field technicians submit service records and photos. The maintenance office reviews them, requests corrections and issues versioned quotations and invoices through a 12-column INDEX. Photos and signed PDFs require authorization.

[Handoff behavior prototype v1.1](docs/behavior-prototype.md#english) connects daily handoffs, behavior and effort analysis, and candidates for first-return prediction.

This public collaboration snapshot is based on `a317659`. See [sampling](docs/research-sampling.md#english) and the [snapshot configuration example](docs/research-snapshot.yml.example). Keep staff data, credentials and production records out of Git.

### Run locally

Use Node.js 24 and PostgreSQL 16 or later. After copying the environment file, set a random `BETTER_AUTH_SECRET` of at least 32 characters in `.env.local`. Local attachments use `.data/assets`. Use private S3-compatible storage in production.

```powershell
Copy-Item .env.example .env.local
npm ci
$env:DATABASE_URL = "postgres://maintenance:password@localhost:5432/maintenance"
npm run db:migrate
npm run dev
```

### Staff accounts

Self-registration is disabled. In an environment with the provisioning scripts installed, an administrator can use the following commands. The password prompt hides input. The public snapshot omits internal bootstrap scripts.

```powershell
npm run staff:provision -- --phone +85291234567 --name "維修員" --staff-code W001 --role worker
npm run staff:provision -- --phone +85292345678 --name "維修部" --staff-code O001 --role office
```

Workers see their own tasks. Office staff review, price and issue documents. Managers can also view the staff list.

### Test both roles together

Open <http://localhost:3000> in a regular window for the office and a private or InPrivate window for the technician. Separate cookies let you follow submission, review, return and resubmission without switching accounts. Two ordinary tabs share a session.

### Verify

```powershell
npm test
npm run typecheck
npm run build
npm audit
```

See [deployment and recovery](DEPLOYMENT.md#english).

### Staff administration

After migrations, a database operator provisions a dedicated administrator. Replace the example number before production use.

```powershell
npm run staff:provision -- --phone +85290000000 --name "員工管理員" --staff-code ADMIN01 --role staff_admin
```

Open the staff administrator sign-in from the login page. Resetting a staff password invalidates the account's existing sessions. A database operator can reset the administrator password with the following command.

```powershell
npm run staff:provision -- --phone +85290000000 --reset-admin-password yes
```

## 文件索引 · Documentation

| 中文 | English |
|---|---|
| [部署与运维](DEPLOYMENT.md#中文) | [Deployment and operations](DEPLOYMENT.md#english) |
| [商業文件生成與下載](DOCUMENT_BEHAVIOR.md#中文) | [Commercial documents](DOCUMENT_BEHAVIOR.md#english) |
| [公開版本說明](PUBLIC-RELEASE.md#中文) | [Public release notes](PUBLIC-RELEASE.md#english) |
| [私人研究工作台与实验操作](RESEARCH_GUIDE.md#中文) | [Research workspace and experiment guide](RESEARCH_GUIDE.md#english) |
| [交付物 2：标准 API 契约（JSON Schema 规范）](docs/API_CONTRACT.md#中文) | [API contract and JSON schemas](docs/API_CONTRACT.md#english) |
| [v2 上線手冊](docs/DEPLOY.md#中文) | [Version 2 deployment guide](docs/DEPLOY.md#english) |
| [現場交接研究本地預覽](docs/FIELD_HANDOFF_PREVIEW.md#中文) | [Local handoff study preview](docs/FIELD_HANDOFF_PREVIEW.md#english) |
| [第一輪小實驗：AI 輔助能否讓問題排查更輕鬆？](docs/FIRST_WORKFLOW_EXPERIMENT.md#中文) | [First experiment on AI-assisted troubleshooting](docs/FIRST_WORKFLOW_EXPERIMENT.md#english) |
| [人因情境支持的 IMS 工作流改善：研究與產品設計](docs/HUMAN_CENTERED_WORKFLOW_RESEARCH.md#中文) | [Human factors in maintenance workflows](docs/HUMAN_CENTERED_WORKFLOW_RESEARCH.md#english) |
| [从使用证据到可验证维护任务](docs/MAINTENANCE_ASSISTANT_METHOD.md#中文) | [Turning observations into maintenance tasks](docs/MAINTENANCE_ASSISTANT_METHOD.md#english) |
| [维修异常交接：埋点与论文研究方案](docs/MAINTENANCE_RESEARCH_PROTOCOL.md#中文) | [Instrumenting handoff exceptions](docs/MAINTENANCE_RESEARCH_PROTOCOL.md#english) |
| [補填體驗：本地小型研究](docs/PHONE_RECOVERY_PILOT.md#中文) | [Phone number correction pilot](docs/PHONE_RECOVERY_PILOT.md#english) |
| [面向企业维修工作流的证据驱动软件迭代研究方案](docs/RESEARCH_ADAPTIVE_SOFTWARE.md#中文) | [Evidence-driven software iteration](docs/RESEARCH_ADAPTIVE_SOFTWARE.md#english) |
| [研究快照執行方式](docs/RESEARCH_SNAPSHOT_WORKER.md#中文) | [Running research snapshots](docs/RESEARCH_SNAPSHOT_WORKER.md#english) |
| [交付物 1：前后端任务拆解清单（按功能闭环划分）](docs/TASKS.md#中文) | [Implementation checklist](docs/TASKS.md#english) |
| [三端界面细化](docs/UI_DESIGN_2026-11-25.md#中文) | [Interface design for the three roles](docs/UI_DESIGN_2026-11-25.md#english) |
| [維修協作工作台：量測與圖表口徑](docs/research-measurement.md#中文) | [Measurement and chart definitions](docs/research-measurement.md#english) |
| [維修服務單首次覆核的取樣方法](docs/research-sampling.md#中文) | [Sampling first reviews](docs/research-sampling.md#english) |
| [公司上線前的領單與交接方案](docs/公司上線前的領單與交接方案.md#中文) | [Claiming and handing over work orders](docs/公司上線前的領單與交接方案.md#english) |
| [数字化交接 × 疲劳：研究方案（v2）](docs/研究方案.md#中文) | [Digital handoffs and fatigue](docs/研究方案.md#english) |
| [補填體驗研究：設計與流程](docs/補填體驗研究-設計與流程.md#中文) | [Form correction study design](docs/補填體驗研究-設計與流程.md#english) |
| [補填體驗研究](docs/補填體驗研究.md#中文) | [Form correction study](docs/補填體驗研究.md#english) |
| [學術研究中心 · 操作與部署](docs/research-lab.md#中文) | [Research lab operations and deployment](docs/research-lab.md#english) |
| [V1 發布與驗收](docs/release-v1.md#中文) | [V1 release and acceptance](docs/release-v1.md#english) |
| [研究中心上線前測試報告](docs/research-lab-test-report.md#中文) | [Pre-release test report](docs/research-lab-test-report.md#english) |
| [交接行為研究原型 v1.1](docs/behavior-prototype.md#中文) | [Handoff behavior research prototype v1.1](docs/behavior-prototype.md#english) |
| [歷史測試 · 電話欄位修正與離線感受問卷](tests/historical/recovery.md#中文) | [Archive · Phone correction and offline frustration survey](tests/historical/recovery.md#english) |
| [歷史測試 · 舊版改善助手與管理分析](tests/historical/research.md#中文) | [Archive · Retired improvement assistant and administrator analyses](tests/historical/research.md#english) |
| [歷史測試 · 分期提示、簡短自評與覆核分析](tests/historical/study-collection.md#中文) | [Archive · ABAB worker prompts, pulse and office analysis](tests/historical/study-collection.md#english) |
