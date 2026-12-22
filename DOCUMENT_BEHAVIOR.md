# 商業文件生成與下載 · Commercial documents

[中文](#中文) · [English](#english)

## 中文

`assets/commercial-template.json` 保留原報價單和發票試算表的欄寬、行高、標籤及線條。客戶、編號、日期、金額與製表人由運行時快照提供，保留公司付款與簽署條款。

預覽和下載共用 PDF 引擎。長工作描述自動續頁，備註和付款條款過長時另加續頁。嵌入靜態 Noto Sans HK 避免可變字型提取錯誤，字形與原表明體及 Times 有別。

文件生成並驗證後才可選位置儲存。瀏覽器支援時開啟原生選擇器，否則使用預設下載位置，避免生成失敗留下空檔。

已測試四個獨立會話、並行建立及提交、編號唯一、辦公室共用可見性、樂觀鎖衝突及獨立登出。同源頁籤共用 Cookie，本機可分用 localhost 和 127.0.0.1。

PGlite 的連線多工器不能隔離未命名預備語句，須設 `DATABASE_POOL_MAX=1`。請求排隊但登入會話獨立。正式 PostgreSQL 預設連線池為 10，應按員工規模調整及壓測，不可用本機模擬器推算正式負載。

## English

`assets/commercial-template.json` records the column widths, row heights, labels and horizontal rules from the user-supplied Desktop/报价单和发票.xls (QUO and INVOICE worksheets). Customer details, references, dates, item values and sample preparer names were removed; runtime snapshots supply them. The company payment and signature wording is retained from the supplied template.

Both browser previews and downloads call the same PDF renderer. Long work descriptions continue on additional pages; oversized remarks/payment terms use continuation sheets. Rendering uses the static embedded Noto Sans HK face to avoid the previously reported variable-font extraction error. Its glyph shapes differ from the spreadsheet's Ming/Times fonts, so pixel-identical font appearance is not claimed.

Downloads are prepared and validated before offering **Choose location and save**. The subsequent user click opens the native save picker where supported; other browsers use their configured download location. This prevents a generation failure from creating an empty selected file.

Multi-user validation currently covers four independent sessions, concurrent case creation/submission, unique numbering, shared office visibility, optimistic conflict rejection and independent logout. The local PGlite development database is not a production load benchmark. Production requires PostgreSQL, an appropriately sized connection pool, and load testing with the expected staff count. Same-origin tabs share browser cookies; localhost (office) and 127.0.0.1 (worker) remain separate for local dual-role testing.

Local PGlite requires DATABASE_POOL_MAX=1 because its socket multiplexer does not isolate unnamed prepared statements between connections. Requests queue on that connection without sharing login sessions. PostgreSQL uses DATABASE_POOL_MAX=10 by default; do not use the development emulator to measure production concurrency.
