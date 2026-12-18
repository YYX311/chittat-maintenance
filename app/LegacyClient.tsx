"use client";

import { useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Startup from "./Startup";
import { createV1QueryClient } from "../src/api/v1/queries";

const Workspace = dynamic(() => import("../src/Workspace"), {
  ssr: false,
  loading: () => <Startup />,
});

export default function LegacyClient() {
  const [queryClient] = useState(() => createV1QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <Workspace />
    </QueryClientProvider>
  );
}
