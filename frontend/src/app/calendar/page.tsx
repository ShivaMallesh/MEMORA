"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, PlatformBadge, StatusBadge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { OpenAIConfigBanner } from "@/components/ui/OpenAIConfigBanner";
import { useToast } from "@/context/ToastContext";
import { ApiError, api } from "@/lib/api";
import { PLATFORMS } from "@/lib/format";
import type {
  CalendarEvent,
  CalendarStatus,
  PlannedSlot,
} from "@/types/memora";

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sun
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday start
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export default function ContentCalendarPage() {
  const { pushToast } = useToast();
  const [view, setView] = useState<"weekly" | "monthly">("weekly");
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);

  // Event Modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState("LinkedIn");
  const [topicName, setTopicName] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [status, setStatus] = useState<CalendarStatus>("planned");
  const [description, setDescription] = useState("");
  const [savingEvent, setSavingEvent] = useState(false);

  // AI Plan Modal
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [postsPerWeek, setPostsPerWeek] = useState(5);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([
    "LinkedIn",
    "X",
    "Blog",
  ]);
  const [weeklyGoal, setWeeklyGoal] = useState("");
  const [planning, setPlanning] = useState(false);
  const [plannedSlots, setPlannedSlots] = useState<PlannedSlot[]>([]);
  const [planSummary, setPlanSummary] = useState("");
  const [aiError, setAiError] = useState<{ message: string; instructions?: string[] } | null>(
    null
  );

  const loadEvents = useCallback(async () => {
    try {
      setLoading(true);
      const list = await api.calendar.list();
      setEvents(list);
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to load calendar",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const calendarDays = useMemo(() => {
    if (view === "weekly") {
      const start = startOfWeek(anchorDate);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const year = anchorDate.getFullYear();
    const month = anchorDate.getMonth();
    const first = new Date(year, month, 1);
    const gridStart = startOfWeek(first);
    return Array.from({ length: 35 }, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      return d;
    });
  }, [view, anchorDate]);

  const openCreateModal = (day?: Date) => {
    setEditingEvent(null);
    setTitle("");
    setPlatform("LinkedIn");
    setTopicName("");
    const d = day || new Date();
    setScheduledDate(d.toISOString().slice(0, 16));
    setStatus("planned");
    setDescription("");
    setEventModalOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setTitle(ev.title);
    setPlatform(ev.platform);
    setTopicName(ev.topic_name || "");
    setScheduledDate(new Date(ev.scheduled_for).toISOString().slice(0, 16));
    setStatus(ev.status);
    setDescription(ev.description || "");
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return;
    try {
      setSavingEvent(true);
      const payload = {
        title: title.trim(),
        platform,
        topic_name: topicName.trim(),
        scheduled_for: new Date(scheduledDate).toISOString(),
        status,
        description: description.trim(),
      };
      if (editingEvent) {
        await api.calendar.update(editingEvent.id, payload);
        pushToast({ kind: "success", title: "Calendar event updated" });
      } else {
        await api.calendar.create(payload);
        pushToast({ kind: "success", title: "Content scheduled" });
      }
      setEventModalOpen(false);
      await loadEvents();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to save event",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingEvent(false);
    }
  };

  const handleDeleteEvent = async () => {
    if (!editingEvent) return;
    try {
      await api.calendar.remove(editingEvent.id);
      pushToast({ kind: "success", title: "Calendar event deleted" });
      setEventModalOpen(false);
      await loadEvents();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleGenerateAiPlan = async (commit: boolean) => {
    try {
      setPlanning(true);
      setAiError(null);
      const weekStart = startOfWeek(anchorDate).toISOString();
      const res = await api.calendar.aiPlan({
        week_start: weekStart,
        posts_per_week: postsPerWeek,
        focus_platforms: selectedPlatforms,
        goal: weeklyGoal.trim() || undefined,
        commit_to_calendar: commit,
      });
      setPlannedSlots(res.slots);
      setPlanSummary(res.reasoning_summary);
      if (commit) {
        pushToast({
          kind: "success",
          title: "AI weekly plan added to calendar",
          description: `${res.committed_events.length} scheduled slots saved to PostgreSQL.`,
        });
        setAiModalOpen(false);
        await loadEvents();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setAiError({ message: err.message, instructions: err.instructions });
      } else {
        pushToast({
          kind: "error",
          title: "AI planning failed",
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setPlanning(false);
    }
  };

  const shiftPeriod = (dir: -1 | 1) => {
    const next = new Date(anchorDate);
    if (view === "weekly") {
      next.setDate(next.getDate() + dir * 7);
    } else {
      next.setMonth(next.getMonth() + dir);
    }
    setAnchorDate(next);
  };

  const headerLabel =
    view === "weekly"
      ? `Week of ${startOfWeek(anchorDate).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}`
      : anchorDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  return (
    <AppShell
      title="Content Calendar"
      subtitle="Plan weekly and monthly distribution across channels with AI weekly scheduling"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setPlannedSlots([]);
              setPlanSummary("");
              setAiError(null);
              setAiModalOpen(true);
            }}
          >
            <Sparkles className="h-3.5 w-3.5 text-purple-400" />
            AI Weekly Plan
          </Button>
          <Button size="sm" onClick={() => openCreateModal()}>
            <Plus className="h-3.5 w-3.5" />
            Schedule Post
          </Button>
        </div>
      }
    >
      {/* Calendar Toolbar */}
      <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => shiftPeriod(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAnchorDate(new Date())}
          >
            Today
          </Button>
          <Button variant="secondary" size="sm" onClick={() => shiftPeriod(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <span className="ml-2 text-sm font-semibold text-white">{headerLabel}</span>
        </div>

        <div className="flex rounded-xl border border-slate-800 bg-navy-950 p-1">
          <button
            type="button"
            onClick={() => setView("weekly")}
            className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
              view === "weekly" ? "bg-brand-violet text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            Weekly
          </button>
          <button
            type="button"
            onClick={() => setView("monthly")}
            className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
              view === "monthly" ? "bg-brand-violet text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            Monthly
          </button>
        </div>
      </Card>

      {/* Calendar Grid */}
      {loading ? (
        <div className="glass-panel h-96 animate-pulse rounded-2xl" />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {calendarDays.map((day) => {
            const dayEvents = events.filter((ev) => sameDay(new Date(ev.scheduled_for), day));
            const isToday = sameDay(day, new Date());
            const isCurrentMonth = day.getMonth() === anchorDate.getMonth();

            return (
              <div
                key={day.toISOString()}
                onClick={() => openCreateModal(day)}
                className={`glass-panel flex min-h-[140px] cursor-pointer flex-col justify-between rounded-2xl p-3 transition hover:border-purple-500/35 ${
                  view === "monthly" && !isCurrentMonth ? "opacity-45" : ""
                } ${isToday ? "ring-1 ring-purple-500/50" : ""}`}
              >
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span
                      className={`text-xs font-semibold ${
                        isToday ? "text-purple-300" : "text-slate-300"
                      }`}
                    >
                      {day.toLocaleDateString("en-US", { weekday: "short" })}{" "}
                      <span className="font-mono">{day.getDate()}</span>
                    </span>
                    <Plus className="h-3 w-3 text-slate-600" />
                  </div>

                  <div className="space-y-1.5">
                    {dayEvents.map((ev) => (
                      <div
                        key={ev.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(ev);
                        }}
                        className="rounded-xl border border-slate-800 bg-navy-950/80 p-2 text-left transition hover:border-purple-400/50"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <PlatformBadge platform={ev.platform} />
                          {ev.ai_generated && (
                            <Sparkles className="h-3 w-3 shrink-0 text-purple-400" />
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] font-medium text-slate-100">
                          {ev.title}
                        </p>
                        <div className="mt-1">
                          <StatusBadge status={ev.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Event Create/Edit Modal */}
      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={editingEvent ? "Edit Scheduled Content" : "Schedule Content Event"}
        subtitle="Persisted in PostgreSQL content_calendar"
      >
        <form onSubmit={handleSaveEvent} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Pricing & Packaging Breakdown"
              required
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Platform</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CalendarStatus)}
                className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
              >
                <option value="planned">Planned</option>
                <option value="in_progress">In Progress</option>
                <option value="scheduled">Scheduled</option>
                <option value="published">Published</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Topic</label>
              <input
                type="text"
                value={topicName}
                onChange={(e) => setTopicName(e.target.value)}
                placeholder="e.g., Product-Led Growth"
                className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Scheduled Date & Time *
            </label>
            <input
              type="datetime-local"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Brief / Notes
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Outline, angle, or linked campaign goals..."
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
            />
          </div>

          {editingEvent?.rationale && (
            <div className="rounded-xl border border-purple-500/25 bg-purple-500/10 p-3 text-xs text-purple-200">
              <span className="font-semibold">AI Rationale: </span>
              {editingEvent.rationale}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-800/80 pt-4">
            {editingEvent ? (
              <Button type="button" variant="danger" size="sm" onClick={handleDeleteEvent}>
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setEventModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingEvent}>
                {editingEvent ? "Update Event" : "Schedule"}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* AI Weekly Plan Modal */}
      <Modal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        title="AI-Generated Weekly Content Plan"
        subtitle="Uses LangGraph memory retrieval, gap analysis, and Brand Voice to propose your weekly slate"
      >
        <div className="space-y-4">
          {aiError && (
            <OpenAIConfigBanner
              message={aiError.message}
              instructions={aiError.instructions}
            />
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Posts This Week
              </label>
              <input
                type="number"
                min={2}
                max={10}
                value={postsPerWeek}
                onChange={(e) => setPostsPerWeek(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Weekly Objective (optional)
              </label>
              <input
                type="text"
                value={weeklyGoal}
                onChange={(e) => setWeeklyGoal(e.target.value)}
                placeholder="e.g., Close Pricing & Packaging gap"
                className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Target Platforms
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PLATFORMS.map((p) => {
                const active = selectedPlatforms.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setSelectedPlatforms((prev) =>
                        prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                      active
                        ? "border-purple-500/40 bg-purple-500/20 text-purple-200"
                        : "border-slate-700 bg-navy-950 text-slate-400"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              loading={planning}
              onClick={() => void handleGenerateAiPlan(false)}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Preview Plan
            </Button>
            <Button loading={planning} onClick={() => void handleGenerateAiPlan(true)}>
              <Sparkles className="h-3.5 w-3.5" />
              Generate & Save to Calendar
            </Button>
          </div>

          {plannedSlots.length > 0 && (
            <div className="space-y-3 border-t border-slate-800 pt-4">
              {planSummary && (
                <p className="rounded-xl border border-purple-500/25 bg-purple-500/10 p-3 text-xs text-purple-100">
                  {planSummary}
                </p>
              )}
              {plannedSlots.map((slot, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-800 bg-navy-950/60 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PlatformBadge platform={slot.platform} />
                      <Badge>{slot.topic_name}</Badge>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {new Date(slot.scheduled_for).toLocaleDateString()}
                    </span>
                  </div>
                  <h5 className="mt-2 text-sm font-semibold text-white">{slot.title}</h5>
                  <p className="mt-1 text-xs text-slate-300">{slot.description}</p>
                  <p className="mt-1.5 text-[11px] text-slate-400">{slot.rationale}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
