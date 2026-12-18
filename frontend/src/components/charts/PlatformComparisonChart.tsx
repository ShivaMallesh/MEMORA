"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PlatformStat } from "@/types/memora";
import { formatNumber } from "@/lib/format";

export function PlatformComparisonChart({
  data,
  height = 260,
}: {
  data: PlatformStat[];
  height?: number;
}) {
  if (!data || data.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500"
      >
        No platform metrics available yet.
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="memoraBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#60A5FA" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#7C3AED" stopOpacity={0.85} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" vertical={false} />
          <XAxis
            dataKey="platform"
            stroke="#64748b"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            stroke="#64748b"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            unit="%"
          />
          <Tooltip
            cursor={{ fill: "rgba(148,163,184,0.06)" }}
            contentStyle={{
              backgroundColor: "#0E1629",
              borderColor: "rgba(148,163,184,0.2)",
              borderRadius: "12px",
              fontSize: "12px",
              color: "#f8fafc",
            }}
            formatter={(value: number, name: string, item: { payload?: PlatformStat }) => {
              if (name === "avg_engagement") {
                const views = item?.payload?.total_views ?? 0;
                return [
                  `${Number(value).toFixed(2)}% (${formatNumber(views)} views)`,
                  "Avg Engagement",
                ];
              }
              return [value, name];
            }}
          />
          <Bar
            dataKey="avg_engagement"
            fill="url(#memoraBarGrad)"
            radius={[8, 8, 2, 2]}
            maxBarSize={44}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
