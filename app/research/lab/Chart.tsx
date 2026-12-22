"use client";
import { useRef, useEffect } from "react";
import { init, use } from "echarts/core";
import {
  BarChart,
  LineChart,
  SankeyChart,
  BoxplotChart,
  FunnelChart,
  HeatmapChart,
} from "echarts/charts";
import {
  TooltipComponent,
  GridComponent,
  VisualMapComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
use([
  SVGRenderer,
  BarChart,
  LineChart,
  SankeyChart,
  HeatmapChart,
  BoxplotChart,
  FunnelChart,
  GridComponent,
  TooltipComponent,
  VisualMapComponent,
]);
export default function Chart({
  title,
  caption,
  values,
  labels,
  kind = "bar",
  en,
}: {
  title: string;
  caption: string;
  values: (number | null)[];
  labels: string[];
  kind?: string;
  en: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    save = useRef<() => void>(() => {});
  const has = values.some((v) => v !== null);
  useEffect(() => {
    if (!ref.current || !has) return;
    const chart = init(ref.current, undefined, { renderer: "svg" });
    const color = ["#1466cc", "#14877b", "#9171cb", "#ec9551", "#879bb3"];
    const basic = {
      type: kind,
      data: values,
      barMaxWidth: 36,
      itemStyle: { borderRadius: [5, 5, 0, 0] },
      smooth: false,
      connectNulls: false,
    };
    const series =
      kind === "funnel"
        ? {
            type: kind,
            sort: "none",
            top: 12,
            bottom: 12,
            left: "4%",
            width: "56%",
            minSize: "5%",
            label: { position: "right", formatter: "{b}  {c}" },
            data: labels.map((name, i) => ({ name, value: values[i] })),
          }
        : kind === "sankey"
          ? {
              type: kind,
              right: 105,
              left: 8,
              nodeGap: 20,
              data: labels.map((name) => ({ name })),
              links: values
                .map((value, i) => ({
                  source: labels[0],
                  target: labels[i + 1],
                  value,
                }))
                .filter((e) => e.value),
              lineStyle: { color: "gradient", opacity: 0.32 },
            }
          : kind === "boxplot"
            ? { type: kind, data: [values] }
            : kind === "heatmap"
              ? {
                  type: kind,
                  data: values.map((v, i) => [i, 0, v]),
                  label: { show: true },
                }
              : basic;
    const axis = ["sankey", "funnel"].includes(kind)
      ? {}
      : {
          grid: {
            top: 20,
            bottom: 18,
            left: 12,
            right: 24,
            containLabel: true,
          },
          xAxis: {
            type: "category",
            data: labels,
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { hideOverlap: true, color: "#556981" },
          },
          yAxis:
            kind === "heatmap"
              ? { type: "category", data: [""] }
              : {
                  type: "value",
                  splitLine: { lineStyle: { color: "#eaf0f7" } },
                },
        };
    chart.setOption({
      animation: false,
      color,
      tooltip: { trigger: "item", renderMode: "richText" },
      ...axis,
      ...(kind === "heatmap"
        ? {
            visualMap: {
              show: false,
              min: 0,
              max: Math.max(1, ...values.map(Number)),
              inRange: { color: ["#ecf4ff", "#3787d7"] },
            },
          }
        : {}),
      series,
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    save.current = () => {
      const a = document.createElement("a");
      a.download = title + ".svg";
      a.href = chart.getDataURL({ type: "svg", backgroundColor: "#fff" });
      a.click();
    };
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [title, has, kind, labels, values]);
  return (
    <article>
      <header>
        <h3>{title}</h3>
        {has && (
          <button aria-label={title + " SVG"} onClick={() => save.current()}>
            SVG ↓
          </button>
        )}
      </header>
      {has ? (
        <div
          role="img"
          aria-label={title + " " + values.join(" / ")}
          ref={ref}
          className="lab-chart"
        />
      ) : (
        <p>{en ? "No observations" : "暫無觀察值"}</p>
      )}
      <small>{caption}</small>
    </article>
  );
}
