"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  Compass,
  FilePlus2,
  Repeat,
  Sparkles,
  Target,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, PlatformBadge } from "@/components/ui/Badge";
import { OpenAIConfigBanner } from "@/components/ui/OpenAIConfigBanner";
import { useToast } from "@/context/ToastContext";
import { api } from "@/lib/api";
import { formatNumber, formatPercent } from "@/lib/format";
import type { GapAnalysis, GapRecommendation, TopicCoverageItem } from "@/types/memora";

function TopicBucket({
  title,
  subtitle,
  items,
  emptyText,
  tone,
  icon: Icon,
}: {
  title: string;
  subtitle: string;
  items: TopicCoverageItem[];
  emptyText: string;
  tone: "emerald" | "amber" | "blue" | "rose";
  icon: React.ComponentType<{ className?: string }>;
}) {
  const toneStyles = {
    emerald: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
    amber: "border-amber-500/25 bg-amber-500/10 text-amber-300",
    blue: "border-blue-500/25 bg-blue-500/10 text-blue-300",
    rose: "border-rose-500/25 bg-rose-500/10 text-rose-300",
  }[tone];

  return (
    <Card>
      <CardHeader
        title={title}
        subtitle={subtitle}
        action={
          <div className={`flex h-8 w-8 items-center justify-center rounded-xl border ${toneStyles}`}>
            <Icon className="h-4 w-4" />
          </div>
        }
      />
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-800 px-4 py-6 text-center text-xs text-slate-500">
          {emptyText}
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.map((t) => (
            <div
              key={t.topic}
              className="rounded-xl border border-slate-800/80 bg-navy-950/60 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-white">{t.topic}</span>
                <div className="flex items-center gap-2">
                  <Badge className="font-mono text-[11px]">{t.post_count} posts</Badge>
                  {t.post_count > 0 && (
                    <Badge className="border-emerald-500/30 bg-emerald-500/10 font-mono text-[11px] text-emerald-300">
                      {formatPercent(t.avg_engagement)}
                    </Badge>
                  )}
                </div>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{t.reason}</p>
              {t.total_views > 0 && (
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  {formatNumber(t.total_views)} total views
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function ContentGapAnalysisPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [gaps, setGaps] = useState<GapAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingAi, setLoadingAi] = useState(false);

  const loadGaps = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.gaps.get();
      setGaps(res);
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to load gap analysis",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadGaps();
  }, [loadGaps]);

  const handleRunAiRecommendations = async () => {
    try {
      setLoadingAi(true);
      const res = await api.gaps.generateRecommendations();
      setGaps(res);
      if (res.ai_error) {
        pushToast({
          kind: "info",
          title: "OpenAI credentials required",
          description: res.ai_error,
        });
      } else {
        pushToast({
          kind: "success",
          title: "AI gap opportunities generated",
          description: `Identified ${res.ai_recommendations.length} strategic content opportunities.`,
        });
      }
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to generate gap recommendations",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoadingAi(false);
    }
  };

  const handleScheduleRecommendation = async (rec: GapRecommendation) => {
    try {
      const nextDate = new Date(Date.now() + 2 * 86400000).toISOString();
      await api.calendar.create({
        title: rec.suggested_title,
        description: rec.angle,
        platform: rec.recommended_platform,
        topic_name: rec.topic,
        scheduled_for: nextDate,
        status: "planned",
        ai_generated: true,
        rationale: rec.rationale,
      });
      pushToast({
        kind: "success",
        title: "Added to Content Calendar",
        description: `"${rec.suggested_title}" scheduled for upcoming slot.`,
      });
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Could not schedule item",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  return (
    <AppShell
      title="Content Gap Analysis"
      subtitle="Detect repeated themes, stale categories, missing Brand Voice pillars, and AI opportunities"
      actions={
        <Button size="sm" loading={loadingAi} onClick={handleRunAiRecommendations}>
          <Sparkles className="h-3.5 w-3.5" />
          Generate AI Gap Recommendations
        </Button>
      }
    >
      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-panel h-56 animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : gaps ? (
        <div className="space-y-6">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Card>
              <span className="text-xs text-slate-400">Content Analyzed</span>
              <p className="mt-2 font-mono text-2xl font-semibold text-white">
                {gaps.total_content_analyzed}
              </p>
            </Card>
            <Card>
              <span className="text-xs text-slate-400">Unique Topics</span>
              <p className="mt-2 font-mono text-2xl font-semibold text-white">
                {gaps.total_unique_topics}
              </p>
            </Card>
            <Card>
              <span className="text-xs text-slate-400">Missing Brand Pillars</span>
              <p className="mt-2 font-mono text-2xl font-semibold text-rose-300">
                {gaps.missing_topics.length}
              </p>
            </Card>
            <Card>
              <span className="text-xs text-slate-400">Over-Indexed Topics</span>
              <p className="mt-2 font-mono text-2xl font-semibold text-amber-300">
                {gaps.repeated_topics.length}
              </p>
            </Card>
          </div>

          {/* AI Recommendations Section */}
          {(gaps.ai_error || !gaps.ai_configured || gaps.ai_recommendations.length > 0) && (
            <Card className="border-purple-500/25">
              <CardHeader
                title="AI-Powered Gap Recommendations"
                subtitle="High-leverage topics synthesized from your coverage gaps, performance metrics, and Brand Voice"
              />
              {gaps.ai_error ? (
                <OpenAIConfigBanner message={gaps.ai_error} />
              ) : !gaps.ai_configured && gaps.ai_recommendations.length === 0 ? (
                <OpenAIConfigBanner compact />
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {gaps.ai_recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-navy-950/65 p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <PlatformBadge platform={rec.recommended_platform} />
                            <Badge className="border-purple-500/30 bg-purple-500/15 text-purple-200">
                              {rec.topic}
                            </Badge>
                          </div>
                          <Badge
                            className={
                              rec.priority === "high"
                                ? "border-rose-500/30 bg-rose-500/15 text-rose-300"
                                : "border-blue-500/30 bg-blue-500/15 text-blue-300"
                            }
                          >
                            {rec.priority} priority
                          </Badge>
                        </div>
                        <h4 className="mt-3 text-sm font-semibold text-white">
                          {rec.suggested_title}
                        </h4>
                        <p className="mt-1.5 text-xs text-slate-300">{rec.angle}</p>
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                          <span className="font-semibold text-slate-300">Gap Rationale: </span>
                          {rec.rationale}
                        </p>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800/80 pt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            router.push(
                              `/library?new=1&title=${encodeURIComponent(
                                rec.suggested_title
                              )}&platform=${encodeURIComponent(
                                rec.recommended_platform
                              )}&topic=${encodeURIComponent(rec.topic)}`
                            )
                          }
                        >
                          <FilePlus2 className="h-3.5 w-3.5 text-purple-400" />
                          Create Draft
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleScheduleRecommendation(rec)}
                        >
                          <CalendarPlus className="h-3.5 w-3.5 text-blue-400" />
                          Add to Calendar
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* 4-Quadrant DB Coverage Matrix */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <TopicBucket
              title="Missing Topics (Zero Coverage)"
              subtitle="Defined in your Brand Voice pillars without any content yet"
              items={gaps.missing_topics}
              emptyText="All configured Brand Voice pillars have at least one content piece. Add more pillars in Brand Voice to track new territory."
              tone="rose"
              icon={Target}
            />
            <TopicBucket
              title="Repeated / Over-Indexed Topics"
              subtitle="Topics taking excessive library share or showing saturation"
              items={gaps.repeated_topics}
              emptyText="No topic repetition detected—your editorial mix is well-balanced."
              tone="amber"
              icon={Repeat}
            />
            <TopicBucket
              title="Low-Coverage & Stale Topics"
              subtitle="Single-post topics or themes untouched for over 35 days"
              items={gaps.low_coverage_topics}
              emptyText="No low-coverage topics detected."
              tone="blue"
              icon={AlertCircle}
            />
            <TopicBucket
              title="Healthy Covered Topics"
              subtitle="Consistent cadence with strong database engagement"
              items={gaps.covered_topics}
              emptyText="Add multiple posts across your core pillars to build healthy coverage."
              tone="emerald"
              icon={CheckCircle2}
            />
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-center py-12 text-sm text-slate-400">
          <Compass className="mr-2 h-4 w-4" /> No gap data available.
        </div>
      )}
    </AppShell>
  );
}
