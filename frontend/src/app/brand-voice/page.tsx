"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Save, Sparkles, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/context/ToastContext";
import { api } from "@/lib/api";
import type { BrandProfile } from "@/types/memora";

export default function BrandVoicePage() {
  const { pushToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [brandName, setBrandName] = useState("");
  const [industry, setIndustry] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [toneOfVoice, setToneOfVoice] = useState("");
  const [writingGuidelines, setWritingGuidelines] = useState("");
  const [sampleCopy, setSampleCopy] = useState("");

  const [pillars, setPillars] = useState<string[]>([]);
  const [pillarInput, setPillarInput] = useState("");
  const [avoidTopics, setAvoidTopics] = useState<string[]>([]);
  const [avoidInput, setAvoidInput] = useState("");

  const [savedProfile, setSavedProfile] = useState<BrandProfile | null>(null);

  const loadBrand = useCallback(async () => {
    try {
      setLoading(true);
      const profile = await api.brand.get();
      if (profile) {
        setSavedProfile(profile);
        setBrandName(profile.brand_name);
        setIndustry(profile.industry);
        setTargetAudience(profile.target_audience);
        setToneOfVoice(profile.tone_of_voice);
        setWritingGuidelines(profile.writing_guidelines);
        setPillars(profile.content_pillars || []);
        setAvoidTopics(profile.avoid_topics || []);
        setSampleCopy(profile.sample_copy || "");
      }
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to load Brand Voice",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadBrand();
  }, [loadBrand]);

  const addTag = (
    value: string,
    list: string[],
    setter: (v: string[]) => void,
    inputSetter: (v: string) => void
  ) => {
    const clean = value.trim();
    if (!clean) return;
    if (!list.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      setter([...list, clean]);
    }
    inputSetter("");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandName.trim() || !industry.trim() || !targetAudience.trim() || !toneOfVoice.trim()) {
      pushToast({
        kind: "error",
        title: "Missing required fields",
        description: "Brand name, industry, target audience, and tone of voice are required.",
      });
      return;
    }

    try {
      setSaving(true);
      const updated = await api.brand.upsert({
        brand_name: brandName.trim(),
        industry: industry.trim(),
        target_audience: targetAudience.trim(),
        tone_of_voice: toneOfVoice.trim(),
        writing_guidelines: writingGuidelines.trim(),
        content_pillars: pillars,
        avoid_topics: avoidTopics,
        sample_copy: sampleCopy.trim(),
      });
      setSavedProfile(updated);
      pushToast({
        kind: "success",
        title: "Brand Voice saved to PostgreSQL",
        description: "LangGraph agent and Gap Analysis now enforce this brand identity.",
      });
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Save failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const liveCompleteness = Math.round(
    ([
      brandName.trim(),
      industry.trim(),
      targetAudience.trim(),
      toneOfVoice.trim(),
      writingGuidelines.trim(),
      pillars.length > 0 ? "ok" : "",
      avoidTopics.length > 0 ? "ok" : "",
      sampleCopy.trim(),
    ].filter(Boolean).length /
      8) *
      100
  );

  return (
    <AppShell
      title="Brand Voice & Strategy Pillars"
      subtitle="Persistent brand identity injected into every LangGraph recommendation and gap audit"
    >
      {loading ? (
        <div className="glass-panel h-96 animate-pulse rounded-2xl" />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form onSubmit={handleSave} className="space-y-5 lg:col-span-2">
            <Card>
              <CardHeader
                title="Core Brand Identity"
                subtitle="Define who you speak to and how your brand sounds"
              />
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      Brand Name *
                    </label>
                    <input
                      type="text"
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      placeholder="e.g., Veloce AI"
                      required
                      className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">
                      Industry *
                    </label>
                    <input
                      type="text"
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      placeholder="e.g., B2B SaaS & Revenue Operations"
                      required
                      className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Target Audience *
                  </label>
                  <textarea
                    rows={2}
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    placeholder="e.g., Technical founders, VP of Marketing, and Growth Leads at Series A-C SaaS teams"
                    required
                    className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Tone of Voice *
                  </label>
                  <input
                    type="text"
                    value={toneOfVoice}
                    onChange={(e) => setToneOfVoice(e.target.value)}
                    placeholder="e.g., Analytical, crisp, authoritative, zero-fluff"
                    required
                    className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Writing Guidelines
                  </label>
                  <textarea
                    rows={4}
                    value={writingGuidelines}
                    onChange={(e) => setWritingGuidelines(e.target.value)}
                    placeholder="Sentence structure, formatting preferences, CTA style, proof requirements..."
                    className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                  />
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Strategic Content Pillars & Guardrails"
                subtitle="Pillars drive Content Gap Analysis to flag missing strategic categories"
              />
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Core Content Pillars
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={pillarInput}
                      onChange={(e) => setPillarInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addTag(pillarInput, pillars, setPillars, setPillarInput);
                        }
                      }}
                      placeholder="Add pillar (e.g., Pricing & Packaging)"
                      className="flex-1 rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => addTag(pillarInput, pillars, setPillars, setPillarInput)}
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </Button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {pillars.map((p) => (
                      <Badge
                        key={p}
                        className="border-purple-500/30 bg-purple-500/15 py-1 pl-2.5 pr-1.5 text-xs text-purple-200"
                      >
                        {p}
                        <button
                          type="button"
                          onClick={() => setPillars(pillars.filter((x) => x !== p))}
                          className="ml-1 rounded-full p-0.5 hover:bg-purple-500/30"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Topics & Clichés to Avoid
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={avoidInput}
                      onChange={(e) => setAvoidInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addTag(avoidInput, avoidTopics, setAvoidTopics, setAvoidInput);
                        }
                      }}
                      placeholder="Add topic to avoid (e.g., Generic AI hype)"
                      className="flex-1 rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => addTag(avoidInput, avoidTopics, setAvoidTopics, setAvoidInput)}
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </Button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {avoidTopics.map((a) => (
                      <Badge
                        key={a}
                        className="border-rose-500/30 bg-rose-500/15 py-1 pl-2.5 pr-1.5 text-xs text-rose-200"
                      >
                        {a}
                        <button
                          type="button"
                          onClick={() => setAvoidTopics(avoidTopics.filter((x) => x !== a))}
                          className="ml-1 rounded-full p-0.5 hover:bg-rose-500/30"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Reference Copy Sample
                  </label>
                  <textarea
                    rows={3}
                    value={sampleCopy}
                    onChange={(e) => setSampleCopy(e.target.value)}
                    placeholder="Paste a paragraph that exemplifies your brand voice..."
                    className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
                  />
                </div>
              </div>

              <div className="mt-5 flex justify-end border-t border-slate-800/80 pt-4">
                <Button type="submit" loading={saving}>
                  <Save className="h-4 w-4" />
                  Save Brand Profile
                </Button>
              </div>
            </Card>
          </form>

          {/* Live AI Context Preview */}
          <div className="space-y-5">
            <Card>
              <CardHeader
                title="Voice Calibration"
                subtitle="Completeness score for AI grounding"
                action={<Sparkles className="h-4 w-4 text-purple-400" />}
              />
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="text-slate-400">Profile Strength</span>
                <span className="font-mono font-semibold text-purple-300">
                  {liveCompleteness}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-brand-violet to-brand-blue transition-all duration-300"
                  style={{ width: `${liveCompleteness}%` }}
                />
              </div>
              <p className="mt-3 text-xs text-slate-400">
                {savedProfile
                  ? `Last synced to PostgreSQL: ${new Date(savedProfile.updated_at).toLocaleString()}`
                  : "Not saved yet. Save your Brand Voice to anchor all AI recommendations."}
              </p>
            </Card>

            <Card>
              <CardHeader
                title="Live LangGraph Context"
                subtitle="Exact Brand Voice slice injected into Node 5"
              />
              <div className="space-y-3 rounded-xl border border-slate-800 bg-navy-950/70 p-4 font-mono text-xs text-slate-300">
                <div>
                  <span className="text-slate-500">BRAND:</span>{" "}
                  {brandName || "Unconfigured"}
                </div>
                <div>
                  <span className="text-slate-500">INDUSTRY:</span>{" "}
                  {industry || "Unconfigured"}
                </div>
                <div>
                  <span className="text-slate-500">TONE:</span>{" "}
                  {toneOfVoice || "Unconfigured"}
                </div>
                <div>
                  <span className="text-slate-500">AUDIENCE:</span>{" "}
                  {targetAudience || "Unconfigured"}
                </div>
                <div>
                  <span className="text-slate-500">PILLARS:</span>{" "}
                  {pillars.length > 0 ? pillars.join(" | ") : "None"}
                </div>
                <div>
                  <span className="text-slate-500">AVOID:</span>{" "}
                  {avoidTopics.length > 0 ? avoidTopics.join(" | ") : "None"}
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
