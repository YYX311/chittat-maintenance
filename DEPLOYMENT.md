# 部署与运维 · Deployment and operations

[中文](#中文) · [English](#english)

## 中文

## 环境划分

开发、预生产和生产分别使用独立的 PostgreSQL 数据库、对象存储桶、身份密钥和域名。预生产应使用脱敏或测试数据，不复制生产附件。生产健康检查为 `GET /api/health`；当数据库不可访问或生产变量不完整时返回 HTTP 503。

从 `.env.example` 建立平台密钥配置。生产环境必须满足：

- `BETTER_AUTH_URL` 为正式 HTTPS 地址，`BETTER_AUTH_SECRET` 是独立生成且至少 32 字符的随机值。
- `DATABASE_URL` 指向受管 PostgreSQL，并按供应商要求启用 TLS。
- `OBJECT_STORAGE_MODE=s3`，设置 `S3_BUCKET`、`S3_REGION`；非 AWS 服务再设置 HTTPS `S3_ENDPOINT`。存储桶保持私人，启用服务端加密和版本控制，并通过运行时身份或最小权限密钥授予读写权限。
- 填写中英文公司名称、地址、电话和付款资料；它们会进入正式 PDF。

## 构建和启动

应用提供 Next.js standalone 容器。启动命令会先在 PostgreSQL advisory lock 下执行不可变迁移，再启动服务，多个副本同时发布时只会由一个进程应用迁移。

```powershell
docker build -t chittat-maintenance:release .
docker run --rm --env-file .env.production -p 3000:3000 chittat-maintenance:release
```

平台应在滚动发布前完成数据库备份，将 `/api/health` 配置为就绪探针，并仅在探针成功后接收流量。应用容器以非 root 用户运行。上传大小仍应在反向代理层设置与应用相同或更低的限制。

## 备份和恢复

以下脚本需要 PostgreSQL 客户端工具。备份使用 custom 格式，便于选择性恢复；输出目录不应纳入 Git。

```powershell
.\scripts\backup-db.ps1 -DatabaseUrl $env:DATABASE_URL -OutputDirectory D:\secure-backups
.\scripts\restore-db.ps1 -DatabaseUrl $env:RESTORE_DATABASE_URL -BackupFile D:\secure-backups\maintenance-20260915-120000.dump
```

恢复必须先在独立数据库演练。完成后运行迁移、检查 `/api/health`，并抽查员工权限、服务单、INDEX、单据版本和附件下载。对象存储需要由供应商的版本控制或快照策略单独备份；数据库备份不包含文件内容。

## 预生产验收

1. 开通一名维修人员、一名维修部员工和一名经理，验证手机号密码登录及越权请求被拒绝。
2. 走通维修人员提交、维修部退回、修改重提、确认及修订流程，并验证并发保存会提示冲突而不会覆盖新版本。
3. 导入 12 栏 INDEX，生成服务单、报价和发票；重复下载不会产生新版本，修订后保留旧版本。
4. 验证照片与 PDF 只能由相关维修人员或维修部下载，并核对 ZIP、Excel 和 PDF 内容。
5. 在手机和桌面宽度逐页对照 Cloudflare 基准，完成备份恢复演练后再切换正式域名流量。

正式上线前仍需由公司提供云账号、域名、数据区域、对象存储、正式公司资料和首批员工名单。

## 2026-09-20 双端同步版本

- 正式服务器沿用 Dockerfile 的 standalone 构建，使用真正 PostgreSQL；所有副本必须共享同一数据库、私有对象存储及稳定的 BETTER_AUTH_SECRET。重启、滚动发布均不要重新生成身份密钥。
- 浏览器会话使用持久化 Cookie；维修人员和维修部各自登录，不会因为另一个人登录而注销。同一浏览器同一域名共享 Cookie，测试不同账号请使用独立浏览器配置或普通与无痕窗口。本机也可分别使用 localhost:3000 和 127.0.0.1:3000。
- 当前同步方式是每 5 秒轮询，以及窗口重新获得焦点时更新。编辑页也同步；有未保存输入的任务保留本机内容，不被轮询覆盖。它不是毫秒级实时推送。同一任务并发修改仍使用版本校验，冲突需重新核对，不静默覆盖同事内容。
- 维修部确认完成返回任务列表，INDEX 数据已在同一业务操作中更新。维修人员补交成功后退回提示清除，维修部的已打开页面自动收到新状态。
- 数量允许 0 至 10000 的整数；金额为非负数，最多两位小数，拒绝指数、货币符号及字母。项目单价上限为 100000000；工程收费最多九位整数。前端和服务端同时校验。
- 本地数据库启动使用 npm run db:dev，自动读取 .env.local 的 PGLITE_DATA_DIR/PGLITE_PORT。必须固定到同一数据目录。旧数据库不要覆盖或删除；不兼容的旧字段结构须先备份并单独迁移。
- 本地启动顺序：npm run db:dev；另一个终端 npm run dev -- --hostname 0.0.0.0。生产使用 Docker 中的迁移及启动流程，不运行开发服务器。
- 发布前执行 npm test、npm run typecheck、npm run build 和 npm run test:e2e。浏览器验收自动创建独立临时数据库、随机密码的验收账号和 localhost:3100 服务；不会写入 localhost:3000 的本地数据。验收包括两个已打开编辑页的退回、修改、重提、确认及 INDEX 更新。
- 本轮尚未在公司云账号实际部署，也未做真实 PostgreSQL 多实例压测。需要在预生产验证代理 HTTPS、会话跨副本、附件存储及目标人数的并发负载后再开放正式流量。

## 2026-09-21 审核与本地测试

- 维修部沿用维修人员最后一次提交的完工时间，该字段为只读；未填写完工时间的任务不凭空补时间。维修人员退回修改后重新提交，采用新提交时间。
- 报价备注范本标识和备注正文一起保存。维修人员第 04 步不重复显示退回标注，最终提交仍由服务器校验资料。
- INDEX 默认显示全部年份，重新进入时从第一页显示，最新确认的任务排在最前。翻页期间仍按 URL 同步页码。
- 自动验收使用独立端口 3100、数据库端口 5544、`.next-e2e` 编译目录和系统临时目录的附件。执行后关闭独立服务，丢弃内存数据库；3000 本地服务保持运行。
- `node scripts/archive-test-data.mjs` 仅预览本地旧自动测试记录归档数量；加 `--apply` 才执行。仅匹配 E2E-/SYNC-数字命名，保留最近 3 条测试任务和其他名称记录。先将任务、版本、附件元数据和操作记录写入 `.data/test-data-archives`，然后移出数据库；实际附件文件、项目和编号计数器保留。备份含业务数据，不提交到 Git。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

## Environmental classification

Separate PostgreSQL databases, object storage drums, identity keys and domain names are used for development, pre-production and production. Preproduction should be done using desensitization or test data and not copying production annexes. Production health check-ups are `GET /api/health`; returns HTTP 503 when the database is inaccessible or production variables are incomplete.

Creates a platform key configuration from `.env.example`. The production environment must meet:

- `BETTER_AUTH_URL` is the official HTTPS address, and `BETTER_AUTH_SECRET` is an independently generated random value of at least 32 characters.
- `DATABASE_URL` points to the managed PostgreSQL and is enabled to use TLS as required by the supplier.
- `OBJECT_STORAGE_MODE=s3`, setting `S3_BUCKET`, `S3_REGION`; Non-AWS service reset HTTPS `S3_ENDPOINT`. Keeps the drums private, allows for the encryption and version control of the service and gives read and write permissions by running the identity or the minimum permission key.
- Fill out the name, address, telephone and payment information of the company in English; They'll enter the official PDF.

## Build and start

Apply the provision of the Next.js statusalone container. The start-up command will be executed unmovablely under PostgreSQL advisory lock, then the service will be activated, and multiple copies will be published simultaneously only by a process application.

```powershell
docker build -t chittat-maintenance:release .
docker run --rm --env-file .env.production -p 3000:3000 chittat-maintenance:release
```

The platform should complete the backup of the database before the rolling release, configure the `/api/health` to the ready probe and receive traffic only after the probe has been successful. Apply packagings to run by non root users. The upload size should still be set at the same or lower limit for the reverse agent layer.

## Backup and Recovery

The following script requires the PostgreSQL client tool. Backup is in a custom format to facilitate selective recovery; The output directory should not include Git.

```powershell
.\scripts\backup-db.ps1 -DatabaseUrl $env:DATABASE_URL -OutputDirectory D:\secure-backups
.\scripts\restore-db.ps1 -DatabaseUrl $env:RESTORE_DATABASE_URL -BackupFile D:\secure-backups\maintenance-20260915-120000.dump
```

Recovery must be preceded by an independent database exercise. Run the migration, check `/api/health` after completion, and check the employee privileges, service orders, INDEX, document version and attachment downloads. Object storage needs to be controlled by the vendor ' s version or backed up by a snapshot strategy; Database backup does not contain file content.

## Pre-production acceptance and inspection

1. A maintenance worker, an office employee and a manager were opened to verify the password log-in and the overstep request.
2. Pass through the maintenance staff for submission, office return for modification, modification for resubmission, confirmation and revision processes, and validate and release alerts conflict without covering the new version.
3. Import 12 columns INDEX, generate service orders, quotations and invoices; Repeated downloads do not produce new versions, and the old versions are retained after revision.
4. Validate photos with PDF only if downloaded by the relevant maintenance staff or office, and check ZIP, Excel and PDF content.
5. The flow of official domain names will be switched after the backup restoration exercise is completed by page-by-page comparison between the cell phone and desktop width of the Cloudflare benchmark.

The company is still required to provide cloud accounts, domain names, data areas, object storage, official company information and the first list of employees before official access.

## 2026-09-20 Synchronized version

- The official server follows the Dockerfile standalone construction, using the real PostgreSQL; All copies must be shared in the same database, private object storage and stable Better_AUTH_SECRET. Do not recreate identity keys for restarting, rolling and publishing.
- (a) The browser session is persistent Cookie; Maintenance staff and offices are separately recorded and are not written off because another person is registered. The same browser shares cookies with the same domain name, and tests different accounts using a stand-alone browser configuration or a normal and non-striped window. This machine may also use localhost: 3000 and 127.0.0.1: 3000, respectively.
- The current sync is done every 5 seconds of the query and updates when the window regains its focus. Edit pages are also synchronized; There are unsaved tasks to keep the contents of this machine and not to be covered by the question. It's not millisecond real time push. The same task was accompanied by amendments that were still being used to verify the version, and conflicts needed to be re-checked to cover the work of colleagues without silence.
- Office confirmed the return list, and INDEX data has been updated in the same operation. The maintenance staff returns the change hint for clean-up when it is successfully resubmitted, and the office's open page automatically receives a new status.
- Quantities of integers allowed 0 to 10000; Amounts are non-negative, up to two decimals, and no indices, currency symbols and letters. The maximum unit price for the project is 100,000 000; The cost of the works is up to nine integers. The front and service end are verified simultaneously.
- Local databases start using npm run db:dev, which automatically reads .env.local's PGLITE_DATA_DIR/PGLITE_PORT. must be fixed to the same data directory. Do not overwrite or delete old databases; Incompatible old field structures must be backed up and moved separately.
- Local start order: npm run db:dev; Another terminal npm run dev ---hostname 0.0.0.0. Production uses the migration and startup process in Docker and does not run the development server.
- Run npm test, npm run typecheck, npm run build and npm run test:e2e. (a) The browser automatically creates an independent temporary database, a random password receipt and inspection number and a localhost: 3100 service; Do not write local data for localhost: 3,000. Receiving and inspection includes two returned changes, modifications, re-references, confirmations and updates of the INDEX that have been opened on the editor page.
- The current round has not yet been physically deployed to the company cloud account, nor has it been able to do a true PostgreSQL multi-examples. Official traffic will need to be opened after pre-production certification agent HTTPS, cross-copy of session, attachment storage and load of target population.

## 2026-09-21 Audit and local testing

- The office follows the completion time last submitted by the maintenance staff and the field is read-only; Tasks that did not complete the completion time were not filled out. The maintenance staff returned the modifications and resubmitted them using the new submission time.
- The Quote Model Marking and the Note Body are kept together. The maintenance staff did not repeat step 04 showing a return of the modified label and eventually submitted the information for validation by the server.
- The INDEX default shows all years, re-entering from the first page, and the most recently confirmed tasks are at the top. Sync page numbers with URLs while turning pages.
- Automatically accept and accept attachments to a stand-alone port 3100, database port 5544, `.next-e2e` compile catalogues and provisional catalogues of systems. Close independent services after implementation and discard memory databases; 3000 local services are kept running.
- `node scripts/archive-test-data.mjs` previews only the number of local old automated test records archived; Plus `--apply` to execute. Only E2E-/SYNC-digital names are matched, and the most recent 3 test jobs and other name records are kept. Write tasks, versions, attachment metadata and operations records to `.data/test-data-archives` first, and then move them out of the database; The actual attachment documents, items and numbering counters are retained. The backup contains business data and is not submitted to Git.
