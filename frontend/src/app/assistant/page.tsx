"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  Bot,
  Brain,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  FilePlus2,
  Lightbulb,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { Badge, PlatformBadge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { OpenAIConfigBanner } from "@/components/ui/OpenAIConfigBanner";
import { useToast } from "@/context/ToastContext";
import { ApiError, api } from "@/lib/api";
import { formatPercent, formatRelativeTime, PLATFORMS } from "@/lib/format";
import type {
  AssistantMode,
  ChatMessage,
  ChatSession,
  ContentIdea,
  HindsightOverviewResponse,
  HindsightRetentionStatus,
  HindsightSearchResponse,
  MemorySearchResponse,
  ReasoningTrace,
} from "@/types/memora";

const MODES: Array<{ id: AssistantMode; label: string }> = [
  { id: "strategy", label: "Strategy" },
  { id: "ideas", label: "Idea Generator" },
  { id: "audit", label: "Perf Audit" },
  { id: "repurpose", label: "Repurpose" },
];

const STARTER_PROMPTS = [
  "What topics should we prioritize next week based on our gaps and top engagement?",
  "Analyze our best-performing LinkedIn posts and propose 3 follow-up angles.",
  "Which content themes are over-repeated or underperforming right now?",
  "Draft a high-converting post aligned with our Brand Voice on a missing pillar.",
];

function RetentionBadge({ retention }: { retention?: HindsightRetentionStatus | null }) {
  if (!retention) return null;

  if (retention.retained) {
    return (
      <Badge className="border-emerald-500/30 bg-emerald-500/15 text-[10px] text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        Hindsight Retained ({retention.items_count || 1})
      </Badge>
    );
  }

  if (retention.status === "failed" || retention.status === "unconfigured") {
    return (
      <Badge className="border-rose-500/30 bg-rose-500/15 text-[10px] text-rose-300">
        <XCircle className="h-3 w-3" />
        Retention {retention.status === "unconfigured" ? "Unconfigured" : "Failed"}
      </Badge>
    );
  }

  if (retention.status.startsWith("skipped_")) {
    return (
      <Badge className="border-slate-700 bg-slate-800/70 text-[10px] text-slate-300">
        Retention {retention.status.replace("skipped_", "skipped: ")}
      </Badge>
    );
  }

  return null;
}

function ReasoningTraceCard({
  trace,
  onSaveIdea,
  onScheduleIdea,
}: {
  trace: ReasoningTrace;
  onSaveIdea: (idea: ContentIdea) => void;
  onScheduleIdea: (idea: ContentIdea) => void;
}) {
  const [open, setOpen] = useState(false);

  const hindsightMemories = trace.hindsight_memories || [];
  const hindsightCount = trace.hindsight_memory_count ?? hindsightMemories.length;
  const pgvectorCount = trace.retrieved_memories?.length || 0;
  const pgvectorMode = trace.memory_retrieval_mode || "structured_fallback";

  return (
    <div className="mt-3 space-y-3">
      {trace.ideas && trace.ideas.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
            Actionable Content Ideas
          </p>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {trace.ideas.map((idea, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-700/70 bg-navy-950/75 p-3.5"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <PlatformBadge platform={idea.platform} />
                  <Badge className="border-purple-500/25 bg-purple-500/10 text-[10px] text-purple-200">
                    {idea.topic}
                  </Badge>
                </div>
                <h5 className="mt-2 text-xs font-semibold text-white">{idea.title}</h5>
                <p className="mt-1 text-[11px] text-slate-300">{idea.hook}</p>
                <p className="mt-1.5 text-[11px] text-slate-400">{idea.rationale}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onSaveIdea(idea)}
                  >
                    <FilePlus2 className="h-3 w-3 text-purple-400" />
                    Save Draft
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onScheduleIdea(idea)}
                  >
                    <CalendarPlus className="h-3 w-3 text-blue-400" />
                    Schedule
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-800 bg-navy-950/70">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-slate-300 hover:text-white"
        >
          <span className="flex flex-wrap items-center gap-2">
            <Brain className="h-3.5 w-3.5 text-purple-400" />
            <span>
              Explainable Reasoning & Memory ({hindsightCount} Hindsight • {pgvectorCount}{" "}
              {pgvectorMode === "semantic_pgvector" ? "pgvector" : "SQL fallback"})
            </span>
            {trace.hindsight_reflection_used && (
              <Badge className="border-purple-500/30 bg-purple-500/15 text-[10px] text-purple-200">
                Reflected
              </Badge>
            )}
            <RetentionBadge retention={trace.hindsight_retention} />
          </span>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>

        {open && (
          <div className="space-y-4 border-t border-slate-800/80 px-3.5 py-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <Badge>Intent: {trace.intent}</Badge>
              <Badge>Query: {trace.search_query}</Badge>
              {trace.hindsight_bank_id && (
                <Badge className="border-indigo-500/30 bg-indigo-500/10 font-mono text-[10px] text-indigo-200">
                  Bank: {trace.hindsight_bank_id}
                </Badge>
              )}
              {trace.brand_voice_applied?.brand_name && (
                <Badge className="border-purple-500/30 bg-purple-500/10 text-purple-200">
                  Voice: {trace.brand_voice_applied.brand_name}
                </Badge>
              )}
              {trace.model && <Badge className="font-mono">{trace.model}</Badge>}
            </div>

            {trace.explanation_steps && trace.explanation_steps.length > 0 && (
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Reasoning Chain
                </p>
                <ul className="list-disc space-y-1 pl-4 text-slate-300">
                  {trace.explanation_steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Hindsight Long-Term Memory Section */}
            <div className="space-y-2 rounded-xl border border-indigo-500/25 bg-indigo-950/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Brain className="h-3.5 w-3.5 text-indigo-300" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-200">
                    Hindsight Long-Term Memories Recalled ({hindsightCount})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge className="border-indigo-500/30 bg-indigo-500/15 text-[10px] text-indigo-200">
                    Source: Hindsight
                  </Badge>
                  <Badge
                    className={
                      trace.hindsight_status === "connected"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-300"
                    }
                  >
                    {trace.hindsight_status || "unknown"}
                  </Badge>
                </div>
              </div>

              {trace.hindsight_error && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                  {trace.hindsight_error}
                </p>
              )}

              {hindsightMemories.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  No prior Hindsight memories matched this request yet. Substantive preferences and decisions from this turn will be retained for future sessions.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {hindsightMemories.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-lg border border-indigo-500/20 bg-navy-900/80 px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge className="border-indigo-500/30 bg-indigo-500/15 text-[10px] text-indigo-200">
                            {m.type}
                          </Badge>
                          {m.tags?.slice(0, 3).map((tag) => (
                            <Badge key={tag} className="text-[10px]">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                        {m.scores?.semantic != null && (
                          <Badge className="font-mono text-[10px] text-indigo-300">
                            sem {(m.scores.semantic * 100).toFixed(0)}%
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1.5 leading-relaxed text-slate-200">{m.text}</p>
                      {m.context && (
                        <p className="mt-1 text-[10px] text-slate-400">Context: {m.context}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {trace.hindsight_reflection && (
                <div className="mt-2 rounded-lg border border-purple-500/30 bg-purple-950/25 p-2.5">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                      Hindsight Reflection Synthesis
                    </span>
                    {trace.hindsight_reflection_based_on &&
                      trace.hindsight_reflection_based_on.length > 0 && (
                        <span className="text-[10px] text-purple-300/80">
                          Grounded in {trace.hindsight_reflection_based_on.length} facts
                        </span>
                      )}
                  </div>
                  <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-slate-200">
                    {trace.hindsight_reflection}
                  </p>
                </div>
              )}

              {trace.hindsight_retention && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-navy-950/70 px-2.5 py-2 text-[11px]">
                  <span className="text-slate-400">
                    Retention status:{" "}
                    <span className="font-medium text-slate-200">
                      {trace.hindsight_retention.status}
                    </span>
                    {trace.hindsight_retention.reason
                      ? ` — ${trace.hindsight_retention.reason}`
                      : ""}
                    {trace.hindsight_retention.error
                      ? ` — ${trace.hindsight_retention.error}`
                      : ""}
                  </span>
                  <RetentionBadge retention={trace.hindsight_retention} />
                </div>
              )}
            </div>

            {/* PostgreSQL / pgvector Section (clearly separated) */}
            {trace.retrieved_memories && trace.retrieved_memories.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-navy-900/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Database className="h-3.5 w-3.5 text-blue-300" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                      PostgreSQL Content Memories ({pgvectorCount})
                    </span>
                  </div>
                  <Badge className="border-blue-500/30 bg-blue-500/10 text-[10px] text-blue-200">
                    Source: {pgvectorMode === "semantic_pgvector" ? "pgvector" : "PostgreSQL (structured_fallback)"}
                  </Badge>
                </div>
                <div className="space-y-1.5">
                  {trace.retrieved_memories.map((m) => (
                    <div
                      key={m.content_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-navy-950/70 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-200">{m.title}</p>
                        <p className="text-[11px] text-slate-400">
                          {m.platform} • {formatPercent(m.engagement_rate)} engagement
                        </p>
                      </div>
                      <Badge className="font-mono text-[10px] text-blue-300">
                        sim {(m.similarity * 100).toFixed(0)}%
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function AssistantInner() {
  const searchParams = useSearchParams();
  const { pushToast } = useToast();

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mode, setMode] = useState<AssistantMode>("strategy");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [openaiBlock, setOpenaiBlock] = useState<{
    message: string;
    instructions?: string[];
  } | null>(null);

  // Inspect Memory Modal (Dual Tab: Hindsight + PostgreSQL/pgvector)
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryTab, setMemoryTab] = useState<"hindsight" | "pgvector">("hindsight");

  // Hindsight State
  const [hsOverview, setHsOverview] = useState<HindsightOverviewResponse | null>(null);
  const [hsLoadingOverview, setHsLoadingOverview] = useState(false);
  const [hsQuery, setHsQuery] = useState("");
  const [hsIncludeReflect, setHsIncludeReflect] = useState(true);
  const [hsSearching, setHsSearching] = useState(false);
  const [hsSearchResult, setHsSearchResult] = useState<HindsightSearchResponse | null>(null);

  // PostgreSQL / pgvector State
  const [memQuery, setMemQuery] = useState("");
  const [memLoading, setMemLoading] = useState(false);
  const [memResult, setMemResult] = useState<MemorySearchResponse | null>(null);

  // Idea Generator Modal
  const [ideaModalOpen, setIdeaModalOpen] = useState(false);
  const [ideaTopic, setIdeaTopic] = useState("");
  const [ideaPlatform, setIdeaPlatform] = useState("");
  const [ideaCount, setIdeaCount] = useState(4);
  const [generatingIdeas, setGeneratingIdeas] = useState(false);
  const [generatedIdeas, setGeneratedIdeas] = useState<ContentIdea[]>([]);

  const endRef = useRef<HTMLDivElement | null>(null);
  const initialSessionsLoadedRef = useRef(false);

  useEffect(() => {
    const promptParam = searchParams.get("prompt");
    if (promptParam) {
      setInput(promptParam);
    }
  }, [searchParams]);

  const loadHindsightOverview = useCallback(async () => {
    try {
      setHsLoadingOverview(true);
      const data = await api.assistant.hindsightOverview();
      setHsOverview(data);
    } catch {
      // Keep assistant usable even if overview request fails
    } finally {
      setHsLoadingOverview(false);
    }
  }, []);

  const loadSessions = useCallback(async () => {
    try {
      setLoadingSessions(true);
      const list = await api.assistant.listSessions();
      setSessions(list);
      if (!initialSessionsLoadedRef.current) {
        initialSessionsLoadedRef.current = true;
        if (list.length > 0) {
          const first = await api.assistant.getSession(list[0].id);
          setActiveSessionId(first.id);
          setMessages(first.messages);
          setMode(first.mode);
        }
      }
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to load chat history",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoadingSessions(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadSessions();
    void loadHindsightOverview();
  }, [loadSessions, loadHindsightOverview]);

  useEffect(() => {
    if (memoryOpen) {
      void loadHindsightOverview();
    }
  }, [memoryOpen, loadHindsightOverview]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const selectSession = async (id: string) => {
    try {
      const detail = await api.assistant.getSession(id);
      setActiveSessionId(detail.id);
      setMessages(detail.messages);
      setMode(detail.mode);
      setOpenaiBlock(null);
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Could not open session",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleNewChat = () => {
    setActiveSessionId(null);
    setMessages([]);
    setOpenaiBlock(null);
  };

  const handleDeleteSession = async (id: string) => {
    try {
      await api.assistant.deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) {
        setActiveSessionId(null);
        setMessages([]);
      }
      pushToast({ kind: "success", title: "Session deleted" });
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to delete session",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleSend = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || sending) return;

    setInput("");
    setOpenaiBlock(null);

    const optimisticUserMsg: ChatMessage = {
      id: `temp-${Date.now()}`,
      session_id: activeSessionId || "pending",
      role: "user",
      content: prompt,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      setSending(true);
      const res = await api.assistant.chat({
        session_id: activeSessionId,
        message: prompt,
        mode,
      });
      setActiveSessionId(res.session.id);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUserMsg.id),
        res.user_message,
        res.assistant_message,
      ]);
      setSessions((prev) => {
        const exists = prev.some((s) => s.id === res.session.id);
        if (exists) {
          return prev.map((s) => (s.id === res.session.id ? res.session : s));
        }
        return [res.session, ...prev];
      });
      void loadHindsightOverview();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setInput(prompt);
      if (err instanceof ApiError && err.status === 503) {
        setOpenaiBlock({ message: err.message, instructions: err.instructions });
      } else {
        pushToast({
          kind: "error",
          title: "AI Strategist error",
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleSaveIdea = async (idea: ContentIdea) => {
    try {
      const validPlatform = PLATFORMS.includes(idea.platform as (typeof PLATFORMS)[number])
        ? (idea.platform as (typeof PLATFORMS)[number])
        : "LinkedIn";
      await api.content.create({
        title: idea.title,
        summary: idea.hook,
        body: `${idea.hook}\n\nOutline:\n${idea.outline}\n\nStrategic Rationale:\n${idea.rationale}`,
        platform: validPlatform,
        status: "draft",
        content_type: "post",
        topics: idea.topic ? [idea.topic] : [],
      });
      pushToast({
        kind: "success",
        title: "Draft saved to Content Library",
        description: idea.title,
      });
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Could not save draft",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleScheduleIdea = async (idea: ContentIdea) => {
    try {
      await api.calendar.create({
        title: idea.title,
        description: `${idea.hook}\n${idea.outline}`,
        platform: idea.platform,
        topic_name: idea.topic,
        scheduled_for: new Date(Date.now() + 2 * 86400000).toISOString(),
        status: "planned",
        ai_generated: true,
        rationale: idea.rationale,
      });
      pushToast({
        kind: "success",
        title: "Scheduled on Content Calendar",
        description: idea.title,
      });
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Could not schedule idea",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleSearchHindsight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hsQuery.trim().length < 2) return;
    try {
      setHsSearching(true);
      const res = await api.assistant.searchHindsight({
        query: hsQuery.trim(),
        limit: 8,
        include_reflection: hsIncludeReflect,
      });
      setHsSearchResult(res);
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Hindsight search failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setHsSearching(false);
    }
  };

  const handleSearchMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (memQuery.trim().length < 2) return;
    try {
      setMemLoading(true);
      const res = await api.assistant.searchMemory({ query: memQuery.trim(), limit: 6 });
      setMemResult(res);
    } catch (err) {
      pushToast({
        kind: "error",
        title: "PostgreSQL memory search failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMemLoading(false);
    }
  };

  const handleGenerateStandaloneIdeas = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setGeneratingIdeas(true);
      setOpenaiBlock(null);
      const res = await api.assistant.generateIdeas({
        focus_topic: ideaTopic.trim() || undefined,
        platform: ideaPlatform || undefined,
        count: ideaCount,
      });
      setGeneratedIdeas(res.ideas);
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setOpenaiBlock({ message: err.message, instructions: err.instructions });
        setIdeaModalOpen(false);
      } else {
        pushToast({
          kind: "error",
          title: "Idea generation failed",
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setGeneratingIdeas(false);
    }
  };

  return (
    <AppShell
      title="AI Content Assistant"
      subtitle="6-node LangGraph strategy agent powered by Hindsight long-term memory, pgvector & Brand Voice"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setMemoryTab("hindsight");
              setMemoryOpen(true);
            }}
          >
            <Brain className="h-3.5 w-3.5 text-indigo-400" />
            Inspect Memory
            {hsOverview && (
              <span className="ml-1 rounded-md bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200">
                {hsOverview.total_memories}
              </span>
            )}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setIdeaModalOpen(true)}>
            <Lightbulb className="h-3.5 w-3.5 text-purple-400" />
            Idea Generator
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Sessions Sidebar */}
        <div className="glass-panel flex h-[calc(100vh-12rem)] flex-col rounded-2xl p-3.5 lg:col-span-3">
          <Button onClick={handleNewChat} className="mb-3 w-full" size="sm">
            <MessageSquarePlus className="h-3.5 w-3.5" />
            New Strategy Chat
          </Button>

          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Session History
          </p>

          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {loadingSessions ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-800/50" />
                ))}
              </div>
            ) : sessions.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-slate-500">
                No previous conversations yet.
              </p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => selectSession(s.id)}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                    activeSessionId === s.id
                      ? "border-purple-500/40 bg-purple-500/15 text-white"
                      : "border-transparent bg-navy-950/40 text-slate-300 hover:border-slate-800 hover:bg-slate-800/40"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{s.title}</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {s.mode} • {s.message_count} msgs • {formatRelativeTime(s.updated_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteSession(s.id);
                    }}
                    className="rounded-md p-1 text-slate-500 opacity-0 transition hover:bg-slate-800 hover:text-rose-300 group-hover:opacity-100"
                    aria-label="Delete session"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Conversational Workspace */}
        <div className="glass-panel flex h-[calc(100vh-12rem)] flex-col rounded-2xl lg:col-span-9">
          {/* Mode + Hindsight Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-5 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    mode === m.id
                      ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-500/40"
                      : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMemoryTab("hindsight");
                  setMemoryOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-navy-950/70 px-2.5 py-1 text-[11px] transition hover:border-indigo-500/40"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    hsOverview?.connected
                      ? "bg-emerald-400"
                      : hsOverview?.configured === false
                        ? "bg-amber-400"
                        : "bg-slate-500"
                  }`}
                />
                <span className="text-slate-300">
                  Hindsight:{" "}
                  {hsOverview
                    ? hsOverview.connected
                      ? `${hsOverview.total_memories} memories`
                      : "Offline"
                    : "Checking..."}
                </span>
              </button>
              <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Sparkles className="h-3 w-3 text-purple-400" />
                LangGraph 6-Node Pipeline
              </span>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            {openaiBlock && (
              <OpenAIConfigBanner
                message={openaiBlock.message}
                instructions={openaiBlock.instructions}
              />
            )}

            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-violet/30 to-brand-blue/30 text-purple-300 ring-1 ring-purple-500/30">
                  <Bot className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-white">
                  Ask MEMORA Anything About Your Content Strategy
                </h3>
                <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-slate-400">
                  MEMORA recalls your private Hindsight long-term memory bank, synthesizes reflections, analyzes engagement metrics, checks topic gaps, and retains new preferences across sessions.
                </p>
                <div className="mt-6 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void handleSend(p)}
                      className="rounded-xl border border-slate-800 bg-navy-950/60 p-3.5 text-left text-xs text-slate-300 transition hover:border-purple-500/40 hover:bg-slate-800/50 hover:text-white"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-3xl rounded-2xl px-4 py-3.5 ${
                      msg.role === "user"
                        ? "bg-gradient-to-r from-brand-violet to-brand-blue text-sm text-white shadow-glow"
                        : "w-full border border-slate-800/90 bg-navy-900/80 text-sm text-slate-200"
                    }`}
                  >
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                    {msg.role === "assistant" && msg.reasoning_trace && (
                      <ReasoningTraceCard
                        trace={msg.reasoning_trace}
                        onSaveIdea={handleSaveIdea}
                        onScheduleIdea={handleScheduleIdea}
                      />
                    )}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-3 rounded-2xl border border-purple-500/25 bg-purple-500/10 px-4 py-3 text-xs text-purple-200">
                <Bot className="h-4 w-4 animate-pulse text-purple-300" />
                Running LangGraph: Understanding request → Recalling Hindsight memories → Analyzing performance & topic gaps → Reflecting & generating with Groq → Retaining learnings...
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="border-t border-slate-800/80 p-4"
          >
            <div className="flex items-end gap-2.5">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Share brand preferences, feedback, or ask for content ideas and weekly strategy..."
                className="flex-1 resize-none rounded-xl border border-slate-700/80 bg-navy-950/80 px-4 py-2.5 text-sm text-slate-100 outline-none transition focus:border-brand-purple"
              />
              <Button type="submit" loading={sending} className="h-11 px-5">
                <Send className="h-4 w-4" />
                Send
              </Button>
            </div>
          </form>
        </div>
      </div>

      {/* Dual Memory Inspector Modal (Hindsight + PostgreSQL/pgvector) */}
      <Modal
        open={memoryOpen}
        onClose={() => setMemoryOpen(false)}
        title="MEMORA Memory Inspector"
        subtitle="Inspect your isolated Hindsight long-term memory bank separately from PostgreSQL/pgvector content search"
      >
        <div className="space-y-4">
          {/* Source Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMemoryTab("hindsight")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  memoryTab === "hindsight"
                    ? "border border-indigo-500/40 bg-indigo-500/20 text-indigo-100"
                    : "border border-slate-800 bg-navy-950/60 text-slate-400 hover:text-slate-200"
                }`}
              >
                <Brain className="h-3.5 w-3.5 text-indigo-300" />
                Hindsight Long-Term Memory
              </button>
              <button
                type="button"
                onClick={() => setMemoryTab("pgvector")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  memoryTab === "pgvector"
                    ? "border border-blue-500/40 bg-blue-500/20 text-blue-100"
                    : "border border-slate-800 bg-navy-950/60 text-slate-400 hover:text-slate-200"
                }`}
              >
                <Database className="h-3.5 w-3.5 text-blue-300" />
                PostgreSQL / pgvector
              </button>
            </div>

            {memoryTab === "hindsight" && (
              <Button
                size="sm"
                variant="secondary"
                loading={hsLoadingOverview}
                onClick={() => void loadHindsightOverview()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Bank
              </Button>
            )}
          </div>

          {memoryTab === "hindsight" ? (
            <div className="space-y-4">
              {/* Connection & Bank Summary */}
              <div className="rounded-xl border border-indigo-500/25 bg-indigo-950/20 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-indigo-300" />
                    <span className="font-semibold text-white">User-Isolated Hindsight Bank</span>
                  </div>
                  {hsOverview?.connected ? (
                    <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> Connected
                      {hsOverview.api_version ? ` (v${hsOverview.api_version})` : ""}
                    </Badge>
                  ) : hsOverview?.configured === false ? (
                    <Badge className="border-amber-500/30 bg-amber-500/15 text-amber-300">
                      <AlertCircle className="h-3 w-3" /> Not Configured
                    </Badge>
                  ) : (
                    <Badge className="border-rose-500/30 bg-rose-500/15 text-rose-300">
                      <XCircle className="h-3 w-3" /> Disconnected
                    </Badge>
                  )}
                </div>

                {hsOverview ? (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-800 bg-navy-950/70 px-3 py-2">
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                          Bank ID (Private to You)
                        </span>
                        <span className="mt-0.5 block break-all font-mono text-[11px] text-indigo-200">
                          {hsOverview.bank_id}
                        </span>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-navy-950/70 px-3 py-2">
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                          Memory Source & Endpoint
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[11px] text-slate-300">
                          Hindsight • {hsOverview.api_url}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-lg border border-slate-800 bg-navy-950/70 px-3 py-2">
                        <span className="text-[10px] text-slate-400">Total Memories</span>
                        <p className="font-mono text-base font-semibold text-white">
                          {hsOverview.total_memories}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-navy-950/70 px-3 py-2">
                        <span className="text-[10px] text-slate-400">Observations</span>
                        <p className="font-mono text-base font-semibold text-purple-300">
                          {hsOverview.total_observations}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-navy-950/70 px-3 py-2">
                        <span className="text-[10px] text-slate-400">Documents</span>
                        <p className="font-mono text-base font-semibold text-slate-200">
                          {hsOverview.total_documents}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-navy-950/70 px-3 py-2">
                        <span className="text-[10px] text-slate-400">Pending / Failed Ops</span>
                        <p className="font-mono text-base font-semibold text-slate-200">
                          {hsOverview.pending_operations} / {hsOverview.failed_operations}
                        </p>
                      </div>
                    </div>

                    {hsOverview.error && (
                      <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
                        {hsOverview.error}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-slate-400">Loading Hindsight bank diagnostics...</p>
                )}
              </div>

              {/* Recall & Reflect Search in Hindsight */}
              <form onSubmit={handleSearchHindsight} className="space-y-2">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                      type="text"
                      value={hsQuery}
                      onChange={(e) => setHsQuery(e.target.value)}
                      placeholder="Recall & reflect on Hindsight memories (e.g., Instagram carousels, target audience)..."
                      className="w-full rounded-xl border border-slate-700/80 bg-navy-950/80 py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-indigo-400"
                    />
                  </div>
                  <Button type="submit" loading={hsSearching}>
                    Recall
                  </Button>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={hsIncludeReflect}
                    onChange={(e) => setHsIncludeReflect(e.target.checked)}
                    className="rounded border-slate-700 bg-navy-950"
                  />
                  Include Hindsight Reflection synthesis
                </label>
              </form>

              {hsSearchResult && (
                <div className="space-y-2.5 rounded-xl border border-indigo-500/25 bg-navy-950/75 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-indigo-200">
                      Recall Results ({hsSearchResult.results.length})
                    </span>
                    <Badge className="border-indigo-500/30 bg-indigo-500/15 text-[10px] text-indigo-200">
                      Source: {hsSearchResult.source} • {hsSearchResult.bank_id}
                    </Badge>
                  </div>

                  {hsSearchResult.error && (
                    <p className="text-[11px] text-rose-300">{hsSearchResult.error}</p>
                  )}

                  {hsSearchResult.reflection && (
                    <div className="rounded-lg border border-purple-500/30 bg-purple-950/25 p-3">
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                        Hindsight Reflection Result
                      </p>
                      <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-slate-200">
                        {hsSearchResult.reflection}
                      </p>
                    </div>
                  )}

                  {hsSearchResult.results.length === 0 ? (
                    <p className="py-2 text-[11px] text-slate-400">
                      No matching Hindsight memories found for this query.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {hsSearchResult.results.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-slate-800 bg-navy-900/75 p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge className="border-indigo-500/30 bg-indigo-500/15 text-[10px] text-indigo-200">
                                {item.type}
                              </Badge>
                              {item.tags.map((t) => (
                                <Badge key={t} className="text-[10px]">
                                  {t}
                                </Badge>
                              ))}
                            </div>
                            {item.scores?.semantic != null && (
                              <Badge className="font-mono text-[10px] text-indigo-300">
                                sem {(item.scores.semantic * 100).toFixed(0)}%
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1.5 text-slate-200">{item.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Stored Bank Memories */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Stored Hindsight Memories ({hsOverview?.memories.length || 0})
                  </h4>
                  <Badge className="border-indigo-500/25 bg-indigo-500/10 text-[10px] text-indigo-200">
                    Source: Hindsight
                  </Badge>
                </div>

                {!hsOverview || hsOverview.memories.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-800 py-5 text-center text-xs text-slate-500">
                    No memories stored in this user bank yet. Send a strategy preference or brand detail in chat to retain memories.
                  </p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {hsOverview.memories.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl border border-slate-800 bg-navy-950/65 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge className="border-indigo-500/30 bg-indigo-500/15 text-[10px] text-indigo-200">
                              {m.type}
                            </Badge>
                            {m.tags.slice(0, 4).map((tag) => (
                              <Badge key={tag} className="text-[10px]">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                          {m.mentioned_at && (
                            <span className="font-mono text-[10px] text-slate-500">
                              {formatRelativeTime(m.mentioned_at)}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 leading-relaxed text-slate-200">{m.text}</p>
                        {m.context && (
                          <p className="mt-1 text-[10px] text-slate-500">Context: {m.context}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Memory Operations */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-slate-400" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Recent Memory Operations
                  </h4>
                </div>
                {!hsOverview || hsOverview.recent_operations.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-800 py-4 text-center text-xs text-slate-500">
                    No recent operations recorded yet.
                  </p>
                ) : (
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {hsOverview.recent_operations.map((op) => (
                      <div
                        key={op.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-navy-950/60 px-3 py-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-slate-200">
                            {op.operation_type}
                          </span>{" "}
                          <span className="text-slate-400">— {op.summary}</span>
                          {op.error && (
                            <p className="mt-0.5 text-[10px] text-rose-300">{op.error}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge
                            className={
                              op.status === "retained" || op.status === "completed"
                                ? "border-emerald-500/30 bg-emerald-500/15 text-[10px] text-emerald-300"
                                : op.status === "failed"
                                  ? "border-rose-500/30 bg-rose-500/15 text-[10px] text-rose-300"
                                  : "text-[10px]"
                            }
                          >
                            {op.status}
                          </Badge>
                          {op.timestamp && (
                            <span className="font-mono text-[10px] text-slate-500">
                              {formatRelativeTime(op.timestamp)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* PostgreSQL / pgvector Tab */
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-500/25 bg-blue-950/15 p-3 text-xs text-slate-300">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    PostgreSQL Content Memory (pgvector)
                  </span>
                  <Badge className="border-blue-500/30 bg-blue-500/15 text-[10px] text-blue-200">
                    Source: pgvector / PostgreSQL
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Searches your Content Library stored in PostgreSQL. If optional OpenAI embeddings are not configured, it uses PostgreSQL keyword fallback (`structured_fallback`) — Hindsight long-term memory runs separately in the Hindsight tab.
                </p>
              </div>

              <form onSubmit={handleSearchMemory} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <input
                    type="text"
                    value={memQuery}
                    onChange={(e) => setMemQuery(e.target.value)}
                    placeholder="Search Content Library posts (e.g., onboarding, PLG, medicine)..."
                    className="w-full rounded-xl border border-slate-700/80 bg-navy-950/80 py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-brand-purple"
                  />
                </div>
                <Button type="submit" loading={memLoading}>
                  Search
                </Button>
              </form>

              {memResult && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge className="border-blue-500/30 bg-blue-500/15 text-blue-200">
                      Source: {memResult.source || "pgvector"} • Mode: {memResult.mode}
                    </Badge>
                    {memResult.note && (
                      <p className="text-[11px] text-amber-300">{memResult.note}</p>
                    )}
                  </div>

                  {memResult.results.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      No matching PostgreSQL content records found.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {memResult.results.map((r) => (
                        <div
                          key={r.content_id}
                          className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 p-3.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-white">{r.title}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <PlatformBadge platform={r.platform} />
                              <span className="font-mono text-xs text-emerald-300">
                                {formatPercent(r.engagement_rate)}
                              </span>
                              {r.topics.map((t) => (
                                <Badge key={t} className="text-[10px]">
                                  {t}
                                </Badge>
                              ))}
                            </div>
                          </div>
                          <Badge className="font-mono text-blue-300">
                            {(r.similarity * 100).toFixed(1)}%
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Standalone Idea Generator Modal */}
      <Modal
        open={ideaModalOpen}
        onClose={() => setIdeaModalOpen(false)}
        title="AI Content Idea Generator"
        subtitle="Generates ideas grounded in Hindsight long-term memories, historical performance, missing pillars, and Brand Voice"
      >
        <form onSubmit={handleGenerateStandaloneIdeas} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Focus Topic (optional)
              </label>
              <input
                type="text"
                value={ideaTopic}
                onChange={(e) => setIdeaTopic(e.target.value)}
                placeholder="e.g., Pricing & Packaging"
                className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Platform</label>
              <select
                value={ideaPlatform}
                onChange={(e) => setIdeaPlatform(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
              >
                <option value="">Any Platform</option>
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-400">Ideas count:</label>
              <input
                type="number"
                min={1}
                max={8}
                value={ideaCount}
                onChange={(e) => setIdeaCount(Number(e.target.value))}
                className="w-16 rounded-lg border border-slate-700 bg-navy-950 px-2.5 py-1 font-mono text-xs text-white"
              />
            </div>
            <Button type="submit" loading={generatingIdeas}>
              <Sparkles className="h-3.5 w-3.5" />
              Generate Ideas
            </Button>
          </div>
        </form>

        {generatedIdeas.length > 0 && (
          <div className="mt-5 space-y-3 border-t border-slate-800 pt-4">
            {generatedIdeas.map((idea, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-800 bg-navy-950/60 p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <PlatformBadge platform={idea.platform} />
                  <Badge className="border-purple-500/25 bg-purple-500/10 text-purple-200">
                    {idea.topic}
                  </Badge>
                </div>
                <h4 className="mt-2 text-sm font-semibold text-white">{idea.title}</h4>
                <p className="mt-1 text-xs text-slate-300">{idea.hook}</p>
                <p className="mt-1.5 text-[11px] text-slate-400">{idea.rationale}</p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void handleSaveIdea(idea)}>
                    <FilePlus2 className="h-3.5 w-3.5" />
                    Save Draft
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void handleScheduleIdea(idea)}>
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Schedule
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </AppShell>
  );
}

export default function AssistantPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-navy-950" />}>
      <AssistantInner />
    </Suspense>
  );
}
