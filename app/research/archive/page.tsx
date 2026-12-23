import { notFound } from "next/navigation";
import { legacyFixture } from "../../../lib/v1/lab-membership";
import ResearchPanel from "../research-panel";

export const metadata = {
  title: "交接歷史分析 · 研究工作台",
  robots: { index: false, follow: false },
};

export default function Page() {
  // The retired report derives episodes from every business audit record.
  // Exercise it only on synthetic data in the isolated regression suite.
  if (!legacyFixture()) notFound();
  return <ResearchPanel />;
}
