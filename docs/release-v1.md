# V1 發布驗收與回退 · V1 release and rollback

[中文](#中文) · [English](#english)

## 中文

### 工人及維修部首日操作

- 工人登入後開新工單，核對客戶、維修項目及相片，先儲存草稿再確認提交。網絡中斷時保留原草稿，連線後核對同步及提交狀態，避免另開重複工單。收到退回通知時從原單修正再交。
- 維修部領取待覆核任務，逐項核對、確認折扣及金額。有問題時指明欄位與修改原因再退回，通過後核對 PDF 及版本。轉交時確認接手人。
- 兩端的研究邀請均可拒絕。加入後在個人設定退出，確認顯示未參與；離線時重新連線再核對。問卷可跳過，不影響交單。

### 試點清單

首日小組驗收登入、草稿、附件、提交、退回補交、覆核與下載。第一週每日對帳首單及重複數，檢查退出後無新增研究事件。第二週核對第 4 單覆蓋、展示缺失、離線延遲及問卷回應。第三週檢查各組共同支持及權重敏感性。第四週鎖定試點，記錄樣本量與分析門檻，未滿足條件時延長觀察，不直接進入正式期。遇越權立即停採；遇丟單或金額錯誤暫停擴大使用並回退業務版本。


以乾淨、已鎖定的 Git 提交建置。測試、預生產及生產各用專屬的域名、Hyperdrive、PostgreSQL、私有 R2 和身份密鑰。先在獨立副本驗證增量遷移、資料及附件還原。不得直接使用倉庫的測試 Worker 或佔位綁定上線。

在安全環境注入 .env.example 的兩組域名、Hyperdrive ID、桶名及當前環境的運行值。BETTER_AUTH_URL 須為該域名的 HTTPS 原點。將身份、化名、管理員電話、VAPID、公司資料和 LAB_CONTACT、LAB_RETENTION 分別存入每個 Worker 的秘密設定。不要把它們寫進 Git。先關閉 LAB_COLLECTION_ENABLED。分別執行以下命令，僅在預生產驗收通過後才選 production。

```sh
node --import tsx scripts/load-v1.mjs
node --import tsx scripts/load-v1.mjs --full
npm run build:vinext
node --import tsx scripts/release-v1.mjs staging
```

生成的 dist/server/wrangler.staging.json 僅供該次發版，生產檔名為 wrangler.production.json。腳本不部署，也不能核實雲端綁定或審批。核對生成版本、域名、名冊、私有桶及密鑰後，用 Wrangler 的 --config 選用生成檔。升級前保存上一版本及備份位置。僅在研究說明、審批或豁免、退出安排和保存期限確認後，設定 LAB_RELEASE_APPROVED 為完整 Git SHA，開啟 LAB_COLLECTION_ENABLED 並重新生成。此設定是本地發布確認，不能代替審批。

壓測使用獨立 PGlite 及真實處理函數，模擬 20 位工人、5 位維修部員工和同一研究員的兩個會話。--full 持續 30 分鐘。另須在預生產用合成資料實測網絡、Workers、PostgreSQL、R2 及壓縮匯出限制。讀取、提交、研究總覽、MCDA 的 P95 目標分別低於 1.5、3、3、1 秒。核對無遺失、重複或跨帳戶可見工單。實機覆蓋 iOS、Android、PWA、離線同步、退出及版本更新。

先檢查 /api/health，再驗證登入、工單、附件、覆核和 PDF。小批開放後每日核對參與、首單、退回、提示展示、問卷及缺失。試點第 2 至 4 週評估共同支持及正式門檻。異常先停研究採集或 MCDA。業務異常回退上一個已驗證 Worker，保留新增資料和快照，禁止重設生產庫。

## English

### First-day guide and pilot checklist

Technicians should verify customer, work items and photos, save the draft and submit. After a lost connection check sync before retrying the original order. Correct returned fields in that same order. Reviewers claim or transfer tasks, verify amounts and discounts, specify fields and reasons on return, and check the approved PDF version. Both roles can decline or withdraw in account settings. Confirm changes online. Surveys are optional.

Start with a small group. Week 1 reconciles submissions, duplicate counts and withdrawals daily. Week 2 checks fourth-order coverage, missing displays, survey response and offline delay. Week 3 inspects overlap and weight sensitivity. Week 4 freezes the pilot and records sample and analysis thresholds. Extend if needed. Stop collection for unauthorized activity. Halt expansion and roll back the business version for lost orders or incorrect amounts.


Build a clean pinned commit. Separate domains, Hyperdrive, PostgreSQL, private R2 and identity secrets across environments. Rehearse upgrades and database and attachment recovery on an isolated copy. Never release the test Worker or placeholder bindings.

Inject both sets of domain, Hyperdrive ID and bucket values from .env.example plus the current environment's runtime values securely. BETTER_AUTH_URL must be the exact HTTPS origin. Provision auth, pseudonym, administrator phone, VAPID, company details, LAB_CONTACT and LAB_RETENTION as secrets on each Worker. Keep them out of Git. Start with LAB_COLLECTION_ENABLED disabled. Use production only after staging passes.

```sh
node --import tsx scripts/load-v1.mjs
node --import tsx scripts/load-v1.mjs --full
npm run build:vinext
node --import tsx scripts/release-v1.mjs staging
```

Use dist/server/wrangler.staging.json or wrangler.production.json in the same directory for this build only. Preflight cannot deploy, validate cloud resources or grant research approval. Verify the revision, domain, roster, private bucket and secrets before selecting the generated file with Wrangler --config. Record the previous revision and backup location. Once notice, approval or exemption, withdrawal and retention are confirmed, set LAB_RELEASE_APPROVED to the full Git SHA, enable LAB_COLLECTION_ENABLED and regenerate. This local acknowledgement does not confer approval.

The isolated PGlite handler test exercises 20 workers, five office users and two sessions for one administrator. --full runs for 30 minutes. Separately test synthetic staging traffic with actual network, Workers, PostgreSQL, R2 and archive limits. Target p95 below 1.5 seconds for reads, 3 seconds for submissions and research overview and 1 second for MCDA. Verify no lost, repeated or cross-account orders. Exercise iOS, Android, PWA, offline recovery, withdrawal and updates on devices.

Check /api/health, sign-in, orders, attachments, first review and PDFs. Roll out to a small group first. Monitor participation, first orders, returns, displays, responses and missingness daily. Review common support and formal limits in weeks 2–4. Disable collection or MCDA independently on anomalies. Roll back business failures to the last verified Worker while preserving records and snapshots. Never reset production.
