"use client";

import React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EngagementTrendPoint } from "@/types/memora";
import { formatNumber } from "@/lib/format";

export function EngagementTrendChart({
  data,
  height = 260,
}: {
  data: EngagementTrendPoint[];
  height?: number;
}) {
  if (!data || data.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500"
      >
        No engagement history recorded yet. Publish or log content metrics to visualize trends.
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="memoraEngagementFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.38} />
              <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" vertical={false} />
          <XAxis
            dataKey="label"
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
            contentStyle={{
              backgroundColor: "#0E1629",
              borderColor: "rgba(148,163,184,0.2)",
              borderRadius: "12px",
              fontSize: "12px",
              color: "#f8fafc",
            }}
            formatter={(value: number, name: string) => {
              if (name === "avg_engagement") return [`${Number(value).toFixed(2)}%`, "Avg Engagement"];
              return [formatNumber(value), "Views"];
            }}
          />
          <Area
            type="monotone"
            dataKey="avg_engagement"
            stroke="#8B5CF6"
            strokeWidth={2.2}
            fillOpacity={1}
            fill="url(#memoraEngagementFill)"
            activeDot={{ r: 5, fill: "#A855F7", stroke: "#fff", strokeWidth: 1.5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
