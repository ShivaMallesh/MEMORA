"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Bot,
  Brain,
  CalendarDays,
  Compass,
  Database,
  Eye,
  FileText,
  Layers,
  Plus,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, PlatformBadge, StatusBadge } from "@/components/ui/Badge";
import { OpenAIConfigBanner } from "@/components/ui/OpenAIConfigBanner";
import { EngagementTrendChart } from "@/components/charts/EngagementTrendChart";
import { PlatformComparisonChart } from "@/components/charts/PlatformComparisonChart";
import { ContentFormModal } from "@/components/content/ContentFormModal";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { ApiError, api } from "@/lib/api";
import { formatNumber, formatPercent, formatRelativeTime } from "@/lib/format";
import type { ContentCreateInput, ContentIdea, DashboardSummary } from "@/types/memora";

export default function DashboardPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [aiIdeas, setAiIdeas] = useState<ContentIdea[]>([]);
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiNotice, setAiNotice] = useState<{ message: string; instructions?: string[] } | null>(
    null
  );

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const data = await api.analytics.dashboard();
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadDashboard();
    }
  }, [user, loadDashboard]);

  const handleCreateContent = async (payload: ContentCreateInput) => {
    await api.content.create(payload);
    pushToast({
      kind: "success",
      title: "Content saved to PostgreSQL",
      description: "Dashboard analytics updated automatically.",
    });
    await loadDashboard();
  };

  const handleLoadStarter = async () => {
    try {
      setSeeding(true);
      const res = await api.settings.seedStarter();
      pushToast({
        kind: "success",
        title: "Starter strategy dataset loaded",
        description: `Created ${res.contents_created} content pieces and ${res.calendar_events_created} calendar events.`,
      });
      await loadDashboard();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to load starter dataset",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleGenerateRecommendations = async () => {
    try {
      setLoadingAi(true);
      setAiNotice(null);
      const res = await api.assistant.generateIdeas({ count: 3 });
      setAiIdeas(res.ideas);
      pushToast({
        kind: "success",
        title: "AI strategy recommendations generated",
        description: "Grounded in your database metrics, gaps, and brand voice.",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setAiNotice({ message: err.message, instructions: err.instructions });
      } else {
        pushToast({
          kind: "error",
          title: "AI request failed",
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setLoadingAi(false);
    }
  };

  return (
    <AppShell
      title="Strategy Overview"
      subtitle="Real-time content intelligence calculated from PostgreSQL & semantic memory"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5 text-purple-400" />
            Add Content
          </Button>
          <Link
            href="/assistant"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-brand-violet to-brand-blue px-3 text-xs font-medium text-white shadow-glow transition hover:brightness-110"
          >
            <Bot className="h-3.5 w-3.5" />
            Ask AI Strategist
          </Link>
        </div>
      }
    >
      {error && (
        <div className="mb-6 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-panel h-32 animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : summary ? (
        <div className="space-y-6">
          {/* Welcome Banner */}
          <Card className="relative overflow-hidden border-purple-500/20 bg-gradient-to-r from-navy-900/90 via-navy-850/90 to-navy-900/90">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge
                    className={
                      summary.hindsight_connected
                        ? "border-indigo-500/30 bg-indigo-500/15 text-indigo-200"
                        : "border-amber-500/30 bg-amber-500/15 text-amber-300"
                    }
                  >
                    <Brain className="h-3 w-3" />
                    {summary.hindsight_connected
                      ? `Hindsight Connected (${summary.hindsight_total_memories ?? 0} memories)`
                      : "Hindsight Offline"}
                  </Badge>
                  <Badge className="border-purple-500/30 bg-purple-500/15 text-purple-200">
                    <Database className="h-3 w-3" />
                    {summary.embedded_count}/{summary.total_content} pgvector Indexed
                  </Badge>
                  <Badge
                    className={
                      summary.has_brand_profile
                        ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/15 text-amber-300"
                    }
                  >
                    {summary.has_brand_profile ? "Brand Voice Active" : "Brand Voice Needed"}
                  </Badge>
                </div>
                <h2 className="text-lg font-semibold text-white">
                  Welcome back, {user?.full_name.split(" ")[0]}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {summary.total_content === 0
                    ? "Your workspace is empty. Add your first content piece or load a starter SaaS dataset into PostgreSQL to explore live analytics."
                    : `Tracking ${summary.total_content} content records across ${summary.platform_breakdown.length} platforms with ${formatPercent(summary.avg_engagement)} average engagement.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {summary.total_content === 0 && (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={seeding}
                    onClick={handleLoadStarter}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Load Starter Strategy Dataset
                  </Button>
                )}
                <Link
                  href="/gaps"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                >
                  <Compass className="h-3.5 w-3.5 text-blue-400" />
                  Run Gap Scan
                </Link>
                <Link
                  href="/calendar"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-purple-400" />
                  Plan Week
                </Link>
              </div>
            </div>
          </Card>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card hover>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Published Content</span>
                <FileText className="h-4 w-4 text-purple-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tabular-nums text-white">
                {summary.total_published}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {summary.total_content} total ({summary.total_drafts} drafts, {summary.total_scheduled} scheduled)
              </p>
            </Card>

            <Card hover>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Average Engagement</span>
                <TrendingUp className="h-4 w-4 text-blue-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tabular-nums text-white">
                {formatPercent(summary.avg_engagement)}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {formatNumber(summary.total_interactions)} total interactions logged
              </p>
            </Card>

            <Card hover>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Total Reach / Views</span>
                <Eye className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tabular-nums text-white">
                {formatNumber(summary.total_views)}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Across {summary.platform_breakdown.length} active channels
              </p>
            </Card>

            <Card hover>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Top Performing</span>
                <ArrowUpRight className="h-4 w-4 text-purple-400" />
              </div>
              {summary.top_performing_content ? (
                <>
                  <p className="mt-3 line-clamp-1 text-sm font-semibold text-white">
                    {summary.top_performing_content.title}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <PlatformBadge platform={summary.top_performing_content.platform} />
                    <span className="font-mono text-xs font-semibold text-emerald-300">
                      {formatPercent(summary.top_performing_content.engagement_rate)}
                    </span>
                  </div>
                </>
              ) : (
                <p className="mt-3 text-xs text-slate-500">
                  No metrics recorded yet.
                </p>
              )}
            </Card>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="Engagement Velocity"
                subtitle="Calculated from persisted content metrics and publication dates"
                action={
                  <Link
                    href="/analytics"
                    className="text-xs font-medium text-purple-400 hover:text-purple-300"
                  >
                    Deep analytics →
                  </Link>
                }
              />
              <EngagementTrendChart data={summary.engagement_trend} height={260} />
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader
                title="Channel Performance"
                subtitle="Average engagement rate by platform"
              />
              <PlatformComparisonChart data={summary.platform_breakdown} height={260} />
            </Card>
          </div>

          {/* AI Recommendations + Recent Activity */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="AI Strategy Recommendations"
                subtitle="Powered by MEMORA's 6-node LangGraph agent, Hindsight memory & Brand Voice"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={loadingAi}
                    onClick={handleGenerateRecommendations}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                    Generate Insights
                  </Button>
                }
              />

              {aiNotice ? (
                <OpenAIConfigBanner
                  message={aiNotice.message}
                  instructions={aiNotice.instructions}
                />
              ) : !summary.openai_configured && aiIdeas.length === 0 ? (
                <OpenAIConfigBanner compact />
              ) : aiIdeas.length > 0 ? (
                <div className="space-y-3">
                  {aiIdeas.map((idea, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-800/90 bg-navy-950/60 p-4 transition hover:border-purple-500/30"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PlatformBadge platform={idea.platform} />
                          <Badge className="border-purple-500/25 bg-purple-500/10 text-purple-200">
                            {idea.topic}
                          </Badge>
                        </div>
                        <Link
                          href={`/assistant?prompt=${encodeURIComponent(
                            `Draft full copy for "${idea.title}" on ${idea.platform}`
                          )}`}
                          className="text-xs font-medium text-purple-400 hover:text-purple-300"
                        >
                          Draft in Assistant →
                        </Link>
                      </div>
                      <h4 className="mt-2 text-sm font-semibold text-white">{idea.title}</h4>
                      <p className="mt-1 text-xs text-slate-300">{idea.hook}</p>
                      <p className="mt-2 text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-300">Why: </span>
                        {idea.rationale}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-slate-800 bg-navy-950/40 p-5 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-medium text-slate-200">
                      Ready to synthesize your next content moves
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Click Generate Insights to query semantic memory, topic gaps, and Brand Voice via LangGraph.
                    </p>
                  </div>
                  <Button size="sm" loading={loadingAi} onClick={handleGenerateRecommendations}>
                    <Bot className="h-3.5 w-3.5" />
                    Run Strategy Agent
                  </Button>
                </div>
              )}
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader
                title="Recent Activity"
                subtitle="Latest workspace mutations in PostgreSQL"
                action={<Activity className="h-4 w-4 text-slate-500" />}
              />
              {summary.recent_activity.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No activity recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {summary.recent_activity.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-800/70 bg-navy-950/40 p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Layers className="h-3.5 w-3.5 shrink-0 text-purple-400" />
                          <p className="truncate text-xs font-medium text-slate-200">
                            {act.title}
                          </p>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
                          {act.subtitle}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="font-mono text-[10px] text-slate-500">
                          {formatRelativeTime(act.timestamp)}
                        </span>
                        {act.status && <StatusBadge status={act.status} />}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}

      <ContentFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateContent}
      />
    </AppShell>
  );
}
