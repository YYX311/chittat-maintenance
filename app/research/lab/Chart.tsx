"use client";
import { useRef, useEffect } from "react";
import { init, use } from "echarts/core";
import {
  RadarChart,
  BarChart,
  LineChart,
  SankeyChart,
  BoxplotChart,
  FunnelChart,
  HeatmapChart,
} from "echarts/charts";
import {
  RadarComponent,
  TooltipComponent,
  GridComponent,
  VisualMapComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
use([
  SVGRenderer,
  RadarChart,
  BarChart,
  LineChart,
  SankeyChart,
  HeatmapChart,
  BoxplotChart,
  FunnelChart,
  GridComponent,
  RadarComponent,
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
    save = useRef<(format: "png" | "svg") => void>(() => {});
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
      kind === "radar"
        ? {
            type: "radar",
            data: [{ value: values }],
            areaStyle: { opacity: 0.18 },
          }
        : kind === "funnel"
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
    const axis =
      kind === "radar"
        ? {
            radar: {
              radius: "48%",
              indicator: labels.map((name) => ({ name, max: 1 })),
              axisName: { width: 70, overflow: "truncate" },
            },
          }
        : ["sankey", "funnel"].includes(kind)
          ? {}
          : {
              grid: {
                top: 20,
                bottom: 18,
                left: 12,
                right: 24,
                outerBoundsMode: "same",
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
    save.current = (format) => {
      const a = document.createElement("a");
      a.download = title + "." + format;
      a.href = chart.getDataURL({ type: "svg", backgroundColor: "#fff" });
      if (format === "png") {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = image.width * 2;
          canvas.height = image.height * 2;
          canvas
            .getContext("2d")
            ?.drawImage(image, 0, 0, canvas.width, canvas.height);
          a.href = canvas.toDataURL();
          a.click();
        };
        image.src = a.href;
      } else a.click();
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
          <div>
            <button
              aria-label={title + " PNG"}
              onClick={() => save.current("png")}
            >
              PNG ↓
            </button>
            <button
              aria-label={title + " SVG"}
              onClick={() => save.current("svg")}
            >
              SVG ↓
            </button>
          </div>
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
