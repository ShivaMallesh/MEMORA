"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Heart,
  MessageSquare,
  Share2,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge, PlatformBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { EngagementTrendChart } from "@/components/charts/EngagementTrendChart";
import { PlatformComparisonChart } from "@/components/charts/PlatformComparisonChart";
import { useToast } from "@/context/ToastContext";
import { api } from "@/lib/api";
import { formatDateShort, formatNumber, formatPercent, PLATFORMS } from "@/lib/format";
import type { PerformanceAnalytics } from "@/types/memora";

const RANGES = [
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "90d", label: "90D" },
  { id: "all", label: "All Time" },
  { id: "custom", label: "Custom" },
];

export default function PerformanceAnalyticsPage() {
  const { pushToast } = useToast();
  const [dateRange, setDateRange] = useState("all");
  const [platform, setPlatform] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [data, setData] = useState<PerformanceAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.analytics.performance({
        date_range: dateRange,
        platform,
        start_date: dateRange === "custom" && startDate ? new Date(`${startDate}T00:00:00Z`).toISOString() : undefined,
        end_date: dateRange === "custom" && endDate ? new Date(`${endDate}T23:59:59Z`).toISOString() : undefined,
      });
      setData(res);
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to load analytics",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [dateRange, platform, startDate, endDate, pushToast]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  return (
    <AppShell
      title="Performance Analytics"
      subtitle="Engagement trends, platform benchmarks, topic velocity, and underperforming alerts"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-800 bg-navy-900 p-1">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setDateRange(r.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  dateRange === r.id
                    ? "bg-brand-violet text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="h-9 rounded-xl border border-slate-800 bg-navy-900 px-3 text-xs text-slate-200 outline-none focus:border-brand-purple"
          >
            <option value="all">All Platforms</option>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {dateRange === "custom" && (
        <Card className="mb-6 flex flex-wrap items-center gap-4 p-4">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">From</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-navy-950 px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">To</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-navy-950 px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
        </Card>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-panel h-28 animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : !data || data.total_records === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No performance records in selected window"
          description="Try widening the date range or add published content with metrics in the Content Library."
          action={
            <Link
              href="/library?new=1"
              className="inline-flex h-9 items-center rounded-xl bg-brand-violet px-4 text-xs font-medium text-white"
            >
              Add Content Metrics
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Metrics Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card>
              <span className="text-xs text-slate-400">Avg Engagement</span>
              <p className="mt-2 font-mono text-2xl font-semibold text-white">
                {formatPercent(data.avg_engagement)}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">{data.total_records} records</p>
            </Card>
            <Card>
              <span className="text-xs text-slate-400">Total Views</span>
              <p className="mt-2 font-mono text-2xl font-semibold text-white">
                {formatNumber(data.total_views)}
              </p>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Likes</span>
                <Heart className="h-3.5 w-3.5 text-rose-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-white">
                {formatNumber(data.total_likes)}
              </p>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Comments</span>
                <MessageSquare className="h-3.5 w-3.5 text-blue-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-white">
                {formatNumber(data.total_comments)}
              </p>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Shares</span>
                <Share2 className="h-3.5 w-3.5 text-purple-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-white">
                {formatNumber(data.total_shares)}
              </p>
            </Card>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Engagement Trend Over Time"
                subtitle="Daily average engagement rate across filtered content"
              />
              <EngagementTrendChart data={data.engagement_trend} height={280} />
            </Card>

            <Card>
              <CardHeader
                title="Platform Comparison"
                subtitle="Engagement efficiency per distribution channel"
              />
              <PlatformComparisonChart data={data.platform_comparison} height={280} />
            </Card>
          </div>

          {/* Top Topics & Platform Table */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Top Performing Topics"
                subtitle="Ranked by average engagement rate from DB records"
              />
              {data.top_topics.length === 0 ? (
                <p className="text-xs text-slate-500">No topic tags recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.top_topics.map((t) => (
                    <div
                      key={t.topic}
                      className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-navy-950/50 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-100">{t.topic}</p>
                        <p className="text-[11px] text-slate-400">
                          {t.posts_count} posts • {formatNumber(t.total_views)} views • Last:{" "}
                          {formatDateShort(t.last_published_at)}
                        </p>
                      </div>
                      <Badge className="border-emerald-500/30 bg-emerald-500/15 font-mono text-emerald-300">
                        {formatPercent(t.avg_engagement)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <CardHeader
                title="Channel Metrics Breakdown"
                subtitle="Volume vs engagement rate by platform"
              />
              <div className="space-y-2.5">
                {data.platform_comparison.map((p) => (
                  <div
                    key={p.platform}
                    className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-navy-950/50 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <PlatformBadge platform={p.platform} />
                      <span className="text-xs text-slate-400">
                        {p.posts_count} pieces ({p.published_count} published)
                      </span>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-xs font-semibold text-white">
                        {formatPercent(p.avg_engagement)}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {formatNumber(p.total_views)} views
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Top vs Underperforming Content */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Top Performing Content"
                subtitle="Highest engagement pieces in range"
                action={<TrendingUp className="h-4 w-4 text-emerald-400" />}
              />
              <div className="space-y-3">
                {data.top_performing.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-800/80 bg-navy-950/50 p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{item.title}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <PlatformBadge platform={item.platform} />
                        <span className="font-mono text-xs text-slate-400">
                          {formatNumber(item.views)} views
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="font-mono text-xs font-semibold text-emerald-300">
                        {formatPercent(item.engagement_rate)}
                      </span>
                      <Link
                        href={`/assistant?prompt=${encodeURIComponent(
                          `What made "${item.title}" perform well and how should we replicate it?`
                        )}`}
                        className="inline-flex items-center gap-0.5 text-[11px] text-purple-400 hover:text-purple-300"
                      >
                        Replicate <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Underperforming Content"
                subtitle="Posts trailing workspace average engagement"
                action={<AlertTriangle className="h-4 w-4 text-amber-400" />}
              />
              {data.underperforming.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  All tracked items meet or exceed average engagement.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.underperforming.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{item.title}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <PlatformBadge platform={item.platform} />
                          <span className="font-mono text-xs text-slate-400">
                            {formatNumber(item.views)} views
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="font-mono text-xs font-semibold text-amber-300">
                          {formatPercent(item.engagement_rate)}
                        </span>
                        <Link
                          href={`/assistant?prompt=${encodeURIComponent(
                            `Audit why "${item.title}" underperformed (${item.engagement_rate}% engagement) and rewrite its hook.`
                          )}`}
                          className="inline-flex items-center gap-0.5 text-[11px] text-purple-400 hover:text-purple-300"
                        >
                          Diagnose <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
