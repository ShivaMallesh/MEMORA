
"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Brain,
  CheckCircle2,
  Database,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { OpenAIConfigBanner } from "@/components/ui/OpenAIConfigBanner";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { ApiError, api } from "@/lib/api";
import type { GroqTestResult, HindsightTestResult, SystemStatus } from "@/types/memora";

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { pushToast } = useToast();

  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [testingGroq, setTestingGroq] = useState(false);
  const [groqTest, setGroqTest] = useState<GroqTestResult | null>(null);
  const [testingHindsight, setTestingHindsight] = useState(false);
  const [hindsightTest, setHindsightTest] = useState<HindsightTestResult | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.settings.status();
      setStatus(data);
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to load system status",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (user) setFullName(user.full_name);
  }, [user]);

  const handleTestGroq = async () => {
    try {
      setTestingGroq(true);
      const res = await api.settings.testGroq();
      setGroqTest(res);
      pushToast({
        kind: res.ok ? "success" : "error",
        title: res.ok ? "Groq API verified" : "Groq check failed",
        description: res.message,
      });
      await loadStatus();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Groq verification failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTestingGroq(false);
    }
  };

  const handleTestHindsight = async () => {
    try {
      setTestingHindsight(true);
      const res = await api.settings.testHindsight();
      setHindsightTest(res);
      pushToast({
        kind: res.ok ? "success" : "error",
        title: res.ok ? "Hindsight verified" : "Hindsight check failed",
        description: res.message,
      });
      await loadStatus();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Hindsight verification failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTestingHindsight(false);
    }
  };

  const handleBackfill = async () => {
    try {
      setBackfilling(true);
      const res = await api.settings.backfillEmbeddings();
      pushToast({
        kind: "success",
        title: "Semantic Memory Indexed",
        description: res.message,
      });
      await loadStatus();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Backfill blocked",
        description:
          err instanceof ApiError
            ? err.message
            : "Could not backfill embeddings.",
      });
    } finally {
      setBackfilling(false);
    }
  };

  const handleSeedStarter = async () => {
    try {
      setSeeding(true);
      const res = await api.settings.seedStarter();
      pushToast({
        kind: "success",
        title: "Starter strategy dataset loaded",
        description: `Added ${res.contents_created} content records and ${res.calendar_events_created} calendar events.`,
      });
      await loadStatus();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Seed failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleResetWorkspace = async () => {
    if (
      !window.confirm(
        "Delete all content, metrics, topics, brand voice, calendar events, chat history, and embeddings in this workspace?"
      )
    ) {
      return;
    }

    try {
      setResetting(true);
      await api.settings.resetWorkspace();
      pushToast({ kind: "success", title: "Workspace data cleared" });
      await loadStatus();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Reset failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setResetting(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      setSavingProfile(true);
      await api.auth.updateMe({ full_name: fullName.trim() });
      await refreshUser();
      pushToast({ kind: "success", title: "Account profile updated" });
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Update failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      setChangingPassword(true);
      await api.auth.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      pushToast({
        kind: "success",
        title: "Password updated successfully",
      });
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Password change failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <AppShell
      title="Settings & Diagnostics"
      subtitle="Verify Hindsight long-term memory, PostgreSQL/pgvector, Groq AI chat, and account preferences"
    >
      {loading ? (
        <div className="space-y-4">
          <div className="glass-panel h-48 animate-pulse rounded-2xl" />
          <div className="glass-panel h-48 animate-pulse rounded-2xl" />
        </div>
      ) : status ? (
        <div className="space-y-6">
          {/* Infrastructure Status Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Database & pgvector */}
            <Card>
              <CardHeader
                title="PostgreSQL & pgvector Status"
                subtitle="Persistent structured + semantic vector storage"
                action={<Database className="h-4 w-4 text-blue-400" />}
              />

              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                  <span className="text-slate-300">PostgreSQL Connection</span>
                  {status.database_connected ? (
                    <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> Connected
                    </Badge>
                  ) : (
                    <Badge className="border-rose-500/30 bg-rose-500/15 text-rose-300">
                      <XCircle className="h-3 w-3" /> Disconnected
                    </Badge>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                  <span className="text-slate-300">pgvector Extension</span>
                  {status.pgvector_enabled ? (
                    <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> Enabled
                    </Badge>
                  ) : (
                    <Badge className="border-amber-500/30 bg-amber-500/15 text-amber-300">
                      Missing
                    </Badge>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                  <span className="text-slate-300">Semantic Memory Coverage</span>
                  <span className="font-mono font-semibold text-white">
                    {status.embedded_contents_count} / {status.total_user_contents} indexed
                  </span>
                </div>

                {status.database_error && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-[11px] text-rose-200">
                    {status.database_error}
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={backfilling}
                    onClick={handleBackfill}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Backfill Missing Embeddings ({status.missing_embeddings_count})
                  </Button>
                </div>
              </div>
            </Card>

            {/* Groq Chat & OpenAI Embedding Status */}
            <Card>
              <CardHeader
                title="AI Provider Configuration"
                subtitle="Groq powers chat and strategy generation; OpenAI is retained for embeddings"
                action={<KeyRound className="h-4 w-4 text-purple-400" />}
              />

              <div className="space-y-3 text-xs">
                {/* Groq API Status */}
                <div className="rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Groq Chat API</span>
                    {status.groq_configured ? (
                      <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Configured (
                        {status.masked_groq_key})
                      </Badge>
                    ) : (
                      <Badge className="border-amber-500/30 bg-amber-500/15 text-amber-300">
                        Not Configured
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                  <span className="text-slate-300">Chat / Strategy Model</span>
                  <span className="font-mono text-slate-200">
                    {status.groq_chat_model}
                  </span>
                </div>

                {/* OpenAI Embeddings */}
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                  <span className="text-slate-300">OpenAI Embeddings (Optional pgvector only)</span>
                  {status.openai_embedding_configured ? (
                    <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> Configured
                    </Badge>
                  ) : (
                    <Badge className="border-slate-700 bg-slate-800/70 text-slate-300">
                      Optional (Not Set)
                    </Badge>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                  <span className="text-slate-300">Embedding Model</span>
                  <span className="font-mono text-slate-200">
                    {status.openai_embedding_model}
                  </span>
                </div>

                {groqTest && (
                  <div
                    className={`rounded-xl border p-3 text-xs ${
                      groqTest.ok
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                        : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                    }`}
                  >
                    {groqTest.message}
                  </div>
                )}

                {!status.groq_configured && (
                  <OpenAIConfigBanner instructions={status.setup_instructions} />
                )}

                <div className="flex justify-end pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={testingGroq}
                    onClick={handleTestGroq}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                    Test Groq Connection
                  </Button>
                </div>
              </div>
            </Card>
          </div>

          {/* Hindsight Long-Term Memory Status */}
          <Card>
            <CardHeader
              title="Hindsight Long-Term Memory"
              subtitle="Central user-isolated memory & reflection engine (does not require OpenAI API key)"
              action={<Brain className="h-4 w-4 text-indigo-400" />}
            />

            <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-3">
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                <span className="text-slate-300">Connection Status</span>
                {status.hindsight_connected ? (
                  <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Connected
                  </Badge>
                ) : status.hindsight_configured ? (
                  <Badge className="border-rose-500/30 bg-rose-500/15 text-rose-300">
                    <XCircle className="h-3 w-3" /> Disconnected
                  </Badge>
                ) : (
                  <Badge className="border-amber-500/30 bg-amber-500/15 text-amber-300">
                    Not Configured
                  </Badge>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                <span className="shrink-0 text-slate-300">User Bank ID</span>
                <span className="truncate font-mono text-[11px] text-indigo-200">
                  {status.hindsight_bank_id || "Unavailable"}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                <span className="text-slate-300">Stored Memories</span>
                <span className="font-mono font-semibold text-white">
                  {status.hindsight_total_memories ?? 0}
                </span>
              </div>
            </div>

            {status.hindsight_error && (
              <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {status.hindsight_error}
              </p>
            )}

            {hindsightTest && (
              <div
                className={`mt-3 rounded-xl border p-3 text-xs ${
                  hindsightTest.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                }`}
              >
                {hindsightTest.message}
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                loading={testingHindsight}
                onClick={handleTestHindsight}
              >
                <Brain className="h-3.5 w-3.5 text-indigo-400" />
                Test Hindsight Connection
              </Button>
            </div>
          </Card>

          {/* Account Settings */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Account Profile"
                subtitle="Manage your workspace user profile"
                action={<ShieldCheck className="h-4 w-4 text-purple-400" />}
              />

              <form onSubmit={handleSaveName} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Email
                  </label>
                  <input
                    type="email"
                    value={user?.email || ""}
                    disabled
                    className="w-full rounded-xl border border-slate-800 bg-navy-950/40 px-3.5 py-2 text-sm text-slate-400"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    minLength={2}
                    className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                  />
                </div>

                <Button type="submit" size="sm" loading={savingProfile}>
                  Save Profile
                </Button>
              </form>
            </Card>

            <Card>
              <CardHeader
                title="Security & Password"
                subtitle="Update your account password"
              />

              <form onSubmit={handlePasswordChange} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    New Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                  />
                </div>

                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  loading={changingPassword}
                >
                  Update Password
                </Button>
              </form>
            </Card>
          </div>

          {/* Workspace Data Tools */}
          <Card>
            <CardHeader
              title="Workspace Data Management"
              subtitle="Seed sample B2B SaaS strategy records into PostgreSQL or reset your workspace"
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                variant="secondary"
                loading={seeding}
                onClick={handleSeedStarter}
              >
                <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                Load Starter Strategy Dataset
              </Button>

              <Button
                size="sm"
                variant="danger"
                loading={resetting}
                onClick={handleResetWorkspace}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Workspace Data
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
