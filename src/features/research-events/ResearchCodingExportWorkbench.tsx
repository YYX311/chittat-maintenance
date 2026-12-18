"use client";

import React, { useCallback, useEffect, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createV1QueryClient } from "../../api/v1/queries";
import {
  ApiV1Error,
  getHandoverCodingSamplesV1,
} from "../../api/v1/client";
import type { AgreementStatsV1 } from "../../api/v1/types";
import type { DoubleBlindCodingSample } from "../../mocks/v1/workspaceMocks";
import { DoubleBlindCodingPanel } from "./DoubleBlindCodingPanel";
import { DatasetExportPanel } from "./DatasetExportPanel";
import "./research-events.css";

function defaultHkDateRange(): { from: string; to: string } {
  const hkNowMs = Date.now() + 8 * 60 * 60 * 1000;
  const to = new Date(hkNowMs).toISOString().slice(0, 10);
  const from = new Date(hkNowMs - 29 * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}

export interface ResearchCodingExportWorkbenchProps {
  embedded?: boolean;
  defaultFrom?: string;
  defaultTo?: string;
  defaultExcludeTest?: "0" | "1";
  periodId?: string;
}

export function ResearchCodingExportWorkbench({
  embedded=false,
  defaultFrom,
  defaultTo,
  defaultExcludeTest = "1",
  periodId,
}: ResearchCodingExportWorkbenchProps) {
  const [queryClient] = useState(() => createV1QueryClient());
  const [dateDefaults] = useState(() => defaultHkDateRange());
  const [samples, setSamples] = useState<DoubleBlindCodingSample[]>([]);
  const [agreementStats, setAgreementStats] = useState<AgreementStatsV1>(
    {doubleCodedCount:0,exactMatchRate:null,cohensKappa:null,quoteVerificationRate:null},
  );
  const [loadingSamples, setLoadingSamples] = useState(true);
  const [samplesError, setSamplesError] = useState<{
    errorCode?: string;
    message: string;
  } | null>(null);

  const loadSamples = useCallback(async () => {
    setLoadingSamples(true);
    setSamplesError(null);
    try {
      const data = await getHandoverCodingSamplesV1({range:embedded && defaultFrom && defaultTo ?
        {from:defaultFrom,to:defaultTo,excludeTest:defaultExcludeTest,periodId}:undefined});
      if (data.samples.length > 0) {
        setSamples(data.samples);
      } else {
        setSamples([]);
      }
      setAgreementStats(data.agreementStats);
    } catch (err) {
      if (err instanceof ApiV1Error) {
        setSamplesError({ errorCode: err.errorCode, message: err.message });
      } else {
        setSamplesError({
          errorCode: "CODING_SAMPLES_LOAD_FAILED",
          message:
            err instanceof Error ? err.message : "無法載入雙盲編碼樣本，請重試。",
        });
      }
    } finally {
      setLoadingSamples(false);
    }
  }, [embedded,defaultFrom,defaultTo,defaultExcludeTest,periodId]);

  useEffect(() => {
    void loadSamples();
  }, [loadSamples]);

  return (
    <QueryClientProvider client={queryClient}>
      <div
        className="re-workbench"
        data-testid="research-coding-export-workbench"
      >
        <DatasetExportPanel embedded={embedded} periodId={periodId}
          defaultFrom={defaultFrom ?? dateDefaults.from}
          defaultTo={defaultTo ?? dateDefaults.to}
          defaultExcludeTest={defaultExcludeTest}
        />
        <DoubleBlindCodingPanel
          samples={samples}
          initialStats={agreementStats}
          isLoading={loadingSamples}
          error={samplesError}
          onRetry={() => void loadSamples()}
        />
      </div>
    </QueryClientProvider>
  );
}
