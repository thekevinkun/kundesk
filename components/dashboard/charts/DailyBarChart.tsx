"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "@teispace/next-themes";
import {
  Chart,
  BarController,
  BarElement,
  LinearScale,
  CategoryScale,
  Tooltip,
} from "chart.js";
import type { DailyCountPoint } from "@/types/analytics";

// Register only what a bar chart needs
Chart.register(BarController, BarElement, LinearScale, CategoryScale, Tooltip);

interface DailyBarChartProps {
  // One point per day of the window, oldest first — quiet days are real zeros
  data: DailyCountPoint[];
  // Word after the number in the tooltip, e.g. "pesan" or "handoff"
  unit: string;
  // Screen-reader description — a canvas has no text of its own
  ariaLabel: string;
  // Bar color; falls back to the org brand color
  color?: string;
}

const DailyBarChart = ({
  data,
  unit,
  ariaLabel,
  color,
}: DailyBarChartProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  // Rebuild when the theme toggles — CSS variables change value
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const style = getComputedStyle(document.documentElement);
    // Explicit color wins; otherwise the live brand color
    const barColor =
      color ?? (style.getPropertyValue("--color-brand").trim() || "#069494");
    const tooltipBg =
      style.getPropertyValue("--color-bg-card").trim() || "#ffffff";
    const tooltipTitle =
      style.getPropertyValue("--color-text-900").trim() || "#0f1117";
    const tooltipBody =
      style.getPropertyValue("--color-text-500").trim() || "#718096";
    const borderColor =
      style.getPropertyValue("--color-border").trim() || "#e8ecf0";
    const gridColor =
      style.getPropertyValue("--color-border-sm").trim() || "#f0f2f4";
    const tickColor =
      style.getPropertyValue("--color-text-400").trim() || "#a0aec0";

    chartRef.current?.destroy();

    // Today is the last point — solid, the other days are paler
    const lastIndex = data.length - 1;
    const barColors = data.map((_, index) =>
      index === lastIndex
        ? barColor
        : `color-mix(in srgb, ${barColor} 45%, transparent)`,
    );

    chartRef.current = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.map((point) => point.date),
        datasets: [
          {
            data: data.map((point) => point.count),
            backgroundColor: barColors,
            hoverBackgroundColor: barColor,
            borderRadius: 4,
            maxBarThickness: 18,
            categoryPercentage: 0.85,
            barPercentage: 0.9,
          },
        ],
      },
      options: {
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => ` ${item.parsed.y} ${unit}`,
            },
            backgroundColor: tooltipBg,
            titleColor: tooltipTitle,
            bodyColor: tooltipBody,
            borderColor,
            borderWidth: 1,
            padding: 10,
            cornerRadius: 10,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              maxTicksLimit: 7,
              color: tickColor,
              font: { family: "var(--font-body)", size: 11 },
            },
          },
          y: {
            // Always from zero — the bar height IS the amount
            beginAtZero: true,
            grid: { color: gridColor },
            border: { display: false, dash: [4, 4] },
            ticks: {
              // Counts are whole numbers — never 0.5 messages
              precision: 0,
              color: tickColor,
              padding: 8,
              font: { family: "var(--font-body)", size: 11 },
            },
          },
        },
        layout: { padding: { top: 8, right: 8, left: 4, bottom: 2 } },
        interaction: { mode: "index", intersect: false },
        animation: { duration: 1000 },
        responsive: true,
        maintainAspectRatio: false,
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [data, unit, color, resolvedTheme]);

  return (
    <div className="h-[140px]" role="img" aria-label={ariaLabel}>
      <canvas ref={canvasRef} />
    </div>
  );
};

export default DailyBarChart;
