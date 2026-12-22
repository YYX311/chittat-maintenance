# 研究快照執行方式 · Running research snapshots

[中文](#中文) · [English](#english)

## 中文

研究管理員在「研究實驗室」選擇日期，再點「重新計算分析快照」。網頁把工作寫入原 PostgreSQL 資料庫。Python 執行器領取排隊工作，計算後同時更新快照與工作狀態。回到網頁按「重新整理資料」即可查看該期間的結果。

在可連線至原 PostgreSQL 的受信任主機上安裝 Python 3.12，執行 `python -m pip install -r scripts/requirements-research.txt`。透過主機的秘密管理方式提供 `DATABASE_URL`；若連線需要專案的 CA 憑證，設定 `PGSSLROOTCERT` 指向該本機檔案。正式連線驗證主機名稱與憑證。保留 TLS 憑證驗證，避免把資料庫連線字串放進程式碼或排程輸出。

```sh
python scripts/compute-research-snapshot.py --drain --max-jobs 10
```

這個命令適合交由既有主機的排程執行。每次處理至多指定數量的任務，完成後結束。多個執行器同時執行時，同一任務只會被其中一個領取。失敗的任務會標記為 `failed`，可以用研究工作台提交新任務。若程序中斷或資料庫連線丟失，交易會回滾，未完成的任務會留在隊列中。

2026-12-03 已從線上重算入口提交並處理 2026-11-04 至 2026-12-03 的預設區間。線上 API 已返回 `ready`，Cloudflare 版本 `4e292970-1b7a-4fc8-9430-192d894c269c` 的瀏覽器畫面已驗證。持續領取工作仍需配置上述 Python 排程主機。

## 分析口徑

- 使用 Beta–Binomial 兩組探索性比較。缺少覆核結果、操作記錄或問卷時，排除於相應比較的分母之外。快照不保存姓名、客戶姓名、電話、地址或工單文字，也不會修改工單。
- 日期範圍沿用研究實驗室 API 的 UTC 半開區間。16:00 的時段分組以香港時間計算。快照依原有標記排除測試資料。
- H2 目前探索填寫負荷評分與退回率的關聯。H3 目前比較兩個提交時段。這些分組比較不等同於原研究計畫中的分層模型或因果估計。
- 原 LightGBM 原型尚待獨立資料驗證。快照暫只提供有覆核結果的個案數，AUC、Brier、SHAP 與升級資格維持未評估。

隔離資料庫整合測試指令為 `node --test tests/research-snapshot-queue.integration.mjs`，需事先安裝上述 Python 依賴。Windows 可使用 `RESEARCH_PYTHON` 指向含依賴的直譯器。測試涵蓋真實 PostgreSQL 語句、快照寫入、未覆核樣本排除、測試資料排除與失敗回滾。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

The research manager selects the date in the "Research Laboratory" and then clicks the "Recalculation Analytic Snapshot". The web page writes jobs in the old PostgreSQL database. The Python Executor receives a queue and calculates the snapshot and working status at the same time. The results of this period can be seen on the page by clicking on "Reorganization of Information".

Install Python 3.12 on a trusted host that can be connected to the original PostgreSQL to execute `python -m pip install -r scripts/requirements-research.txt`. The provision of `DATABASE_URL` via the host 's secret management; If the connection requires a project CA certificate, set `PGSSLROOTCERT` to point to this machine file. The host name and the certificate are officially confirmed online. Keeps the TLS document authentication to avoid placing the database string in process code or schedule output.

```sh
python scripts/compute-research-snapshot.py --drain --max-jobs 10
```

This command is suitable for execution by the existing mainframe schedule. Up to a specified number of tasks are processed each time and completed. When multiple implementers perform the same task simultaneously, only one of them will receive the same task. The failed task will be marked as `failed` and a new task can be submitted from the research desk. If the program is interrupted or the database connection is lost, the transaction will roll back and the unfinished task will remain in the queue.

2026-12-03 Pre-set slots from 2026-11-04 to 2026-12-0 have been submitted and processed from the online recalculation portal. Online API has returned `ready` and the browser image of the Claudeflare version `4e292970-1b7a-4fc8-9430-192d894c269c` has been validated. Still need the Python schedule host mentioned above.

## Analytic caliber

- Use Beta-Binomial for two sets of exploratory comparisons. When the results of the audit, the operational records or the questionnaire are missing, they are excluded from the denominator of the corresponding comparison. The snapshot does not keep the name, client name, telephone, address or worksheet text, nor does it modify the worksheet.
- The date range follows the UTC semi-open space of the research laboratory API. The 1600 hours are grouped in Hong Kong time. Disclose test information with existing tags.
- H2 The correlation between filling in the load rating and the rate of correction of the return is currently being explored. H3 Currently compares the two submission periods. These group comparisons are not equivalent to the stratification models or causal estimates in the original research plan.
- The original LightGBM prototype has yet to be independently validated. For the time being, only the number of cases with the results of the audit has been provided, and AUC, Brier, SHAP and eligibility for upgrades have not been assessed.

The quarantine database integration test command is `node --test tests/research-snapshot-queue.integration.mjs` and requires the installation of the Python dependency described above. Windows can use `RESEARCH_PYTHON` to point to a dependent translator. Tests cover real PostgreSQL statements, snapshot writing, unverified sample exclusions, test exclusions and failed rollbacks.
