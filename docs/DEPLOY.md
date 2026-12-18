# v2 上線手冊

## 資料庫與 Hyperdrive

1. 先在隔離 PostgreSQL 上驗證 000–032，再按編號套用正式庫遷移。已有 030 的現有站只需新增 031（AI 編碼來源）及 032（快照任務錯誤碼）。用 `npm run db:migrate` 檢查歷史校驗。若確認現有站是 [既有部署記錄](DEPLOYMENT_CEE6379_2026-12-02.md) 所載的舊校驗歷史，先核對 000–030 均已登記，再以 `node scripts/migrate.mjs --from=031_research_ai_coding_provenance.sql` 套用增量。
2. 經 Cloudflare 控制台為目標 Supabase PostgreSQL 建立 Hyperdrive，使用私有連線憑據及 TLS。把配置 ID 填到相應 `HYPERDRIVE` 綁定。保留 `DATABASE_POOL_MAX=1`。Node/Docker 用 `.env.example` 所列的 `DATABASE_URL` 直接連線。
3. R2 測試環境使用獨立的 PostgreSQL、Hyperdrive、Worker 和存儲桶。先在 `wrangler.jsonc` 的 `env.r2` 換掉全零的示例 Hyperdrive ID，再為該環境單獨建置及驗證。

## 環境變數及密鑰

- 設定正式 HTTPS 的 `BETTER_AUTH_URL`。用 `wrangler secret put RESEARCH_ADMIN_PHONE` 將已授權的香港手機號放入正式 Worker 的 Secret。設定相互獨立且至少 32 字元的 `BETTER_AUTH_SECRET`、`RESEARCH_PSEUDONYM_SECRET`，保留已部署的值以維持登入及化名連續性。
- 設定 `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`、`VAPID_SUBJECT`。如需首次建立，用 `node scripts/gen-vapid.mjs mailto:<服務維護信箱>` 生成。安全接收輸出，將私鑰存入 Secret。既有訂閱使用原密鑰，不為本次部署重建。
- 原站維持 `OBJECT_STORAGE_MODE=s3`，設定 `S3_ENDPOINT`、`S3_REGION`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`，現有 AWS 變數名稱也受支援。`env.r2` 使用私有的 `PRIVATE_ASSETS` 綁定。
- 設定 `COMPANY_NAME_HK`、`COMPANY_NAME_EN`、`COMPANY_ADDRESS`、`COMPANY_PHONE`、`COMPANY_PAYMENT_DETAILS` 作正式 PDF 抬頭及付款資訊。正式模式缺少必要配置時會回覆 503，日誌只記變數名稱。
- 保留 `AI` 綁定。要啟用 Workers AI 的研究編碼，明確設置 `RESEARCH_AI_ENABLED=1`。模型只接收已存的允許欄位代碼及原因代碼。結果須符合枚舉並逐字引用該證據。失敗時會用確定性基線。沒有 AI 綁定的 Node 環境會使用同一套基線。

## R2 與附件驗證

需要 R2 時，在已啟用 R2 的指定帳號使用 `npx wrangler r2 bucket create chittat-maintenance-private` 建立私有桶，或把實際桶名填到 `env.r2` 的 `PRIVATE_ASSETS`。保持公開存取關閉。用測試工單驗證附件的新增、讀取、刪除及權限再考慮切換正式站。既有 S3 附件若要遷移，必須先對照資料庫物件鍵驗證完整副本，再按環境切換存儲模式。

## 建置、健康檢查及排程

1. 執行 `npm run typecheck`、`npm run typecheck:cloudflare`、`npm test`、`npm run build` 和 `npm run build:vinext`。部署前確認配置名稱仍指向預定 Worker。設定本次 Git SHA 為 `APP_GIT_SHA`（Worker 部署用 `--var APP_GIT_SHA:<git-sha>`，Docker 建置用 `--build-arg APP_GIT_SHA=<git-sha>`）。
2. 上線後請求 `GET /healthz`。`db` 反映連線檢查，`r2`、`vapid`、`ai` 反映配置狀態。使用 S3 或 Node 時，`r2` 和 `ai` 可為 `false`，狀態仍由實際必要配置決定。核對業務端登入、覆核、讀取保存的附件及研究台。
3. Cloudflare 現有 cron 為 `0 1 * * 1-6`（香港時間周一至周六 09:00）。在隔離庫重跑同一批，確認 AI 編碼沒有重複，並核對來源欄位的 `workers-ai` 或 `baseline`，以及人工編碼沒有被改寫。
4. GitHub Actions 需將 `.github/workflows/research-snapshot.yml` 部署至受信任的 GitHub 倉庫默認分支。配置 `DATABASE_URL` Secret，若需要專案 CA，另配 `RESEARCH_DB_CA_PEM`。先手動執行 `workflow_dispatch`，核對日誌、工作狀態及研究頁快照。之後周一 02:00（香港時間）會更新預設 30 日快照並消化排隊任務。成功快照在研究頁顯示 `ready`。排隊任務失敗會記錄 `failed` 和安全錯誤碼，上一份成功快照保留。

## 回滾

先記下上一個 Worker 版本或 Docker 映像，以及當前 S3／R2 綁定。出現回歸時，還原到上一版本並複查 `/api/health`，登入後抽查舊工單和附件。031、032 是向後相容的增量，程式回滾時保留資料表和來源記錄。停用對應 GitHub workflow 可停止快照排程。若已切換 R2，還原前要核對切換後新上傳的物件能在還原的存儲端讀取。
