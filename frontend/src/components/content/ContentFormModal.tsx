"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { PLATFORMS } from "@/lib/format";
import type { ContentCreateInput, ContentItem, ContentStatus, Platform } from "@/types/memora";

export function ContentFormModal({
  open,
  onClose,
  initialContent,
  prefill,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  initialContent?: ContentItem | null;
  prefill?: Partial<ContentCreateInput> | null;
  onSubmit: (payload: ContentCreateInput) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<Platform>("LinkedIn");
  const [status, setStatus] = useState<ContentStatus>("published");
  const [contentType, setContentType] = useState("post");
  const [topicsText, setTopicsText] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [publishedAt, setPublishedAt] = useState("");
  const [views, setViews] = useState("0");
  const [likes, setLikes] = useState("0");
  const [comments, setComments] = useState("0");
  const [shares, setShares] = useState("0");
  const [clicks, setClicks] = useState("0");
  const [impressions, setImpressions] = useState("0");
  const [engagementRate, setEngagementRate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialContent) {
      setTitle(initialContent.title);
      setPlatform(initialContent.platform);
      setStatus(initialContent.status);
      setContentType(initialContent.content_type);
      setTopicsText(initialContent.topics.map((t) => t.name).join(", "));
      setSummary(initialContent.summary || "");
      setBody(initialContent.body);
      setExternalUrl(initialContent.external_url || "");
      setPublishedAt(
        initialContent.published_at ? initialContent.published_at.slice(0, 10) : ""
      );
      setViews(String(initialContent.metrics?.views ?? 0));
      setLikes(String(initialContent.metrics?.likes ?? 0));
      setComments(String(initialContent.metrics?.comments ?? 0));
      setShares(String(initialContent.metrics?.shares ?? 0));
      setClicks(String(initialContent.metrics?.clicks ?? 0));
      setImpressions(String(initialContent.metrics?.impressions ?? 0));
      setEngagementRate(
        initialContent.metrics ? String(initialContent.metrics.engagement_rate) : ""
      );
    } else {
      setTitle(prefill?.title || "");
      setPlatform((prefill?.platform as Platform) || "LinkedIn");
      setStatus(prefill?.status || "draft");
      setContentType(prefill?.content_type || "post");
      setTopicsText((prefill?.topics || []).join(", "));
      setSummary(prefill?.summary || "");
      setBody(prefill?.body || "");
      setExternalUrl(prefill?.external_url || "");
      setPublishedAt("");
      setViews("0");
      setLikes("0");
      setComments("0");
      setShares("0");
      setClicks("0");
      setImpressions("0");
      setEngagementRate("");
    }
  }, [open, initialContent, prefill]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 2) {
      setError("Title must be at least 2 characters.");
      return;
    }
    if (body.trim().length < 5) {
      setError("Body content must be at least 5 characters.");
      return;
    }

    const parsedTopics = topicsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const parsedEng =
      engagementRate.trim() !== "" ? Math.max(0, Math.min(100, Number(engagementRate))) : null;

    const payload: ContentCreateInput = {
      title: title.trim(),
      platform,
      status,
      content_type: contentType.trim() || "post",
      topics: parsedTopics,
      summary: summary.trim(),
      body: body.trim(),
      external_url: externalUrl.trim() || null,
      published_at: publishedAt ? new Date(`${publishedAt}T12:00:00Z`).toISOString() : null,
      metrics: {
        views: Math.max(0, Number(views) || 0),
        likes: Math.max(0, Number(likes) || 0),
        comments: Math.max(0, Number(comments) || 0),
        shares: Math.max(0, Number(shares) || 0),
        clicks: Math.max(0, Number(clicks) || 0),
        impressions: Math.max(0, Number(impressions) || 0),
        engagement_rate: parsedEng,
      },
    };

    try {
      setSaving(true);
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save content.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialContent ? "Edit Content Piece" : "Add Content to Library"}
      subtitle="Saved to PostgreSQL and indexed in semantic pgvector memory."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">Title *</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., How Semantic Memory Changed Our Editorial ROI"
            className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none transition focus:border-brand-purple"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Platform</label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as Platform)}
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
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ContentStatus)}
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
            >
              <option value="draft">Draft</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Format</label>
            <input
              type="text"
              value={contentType}
              onChange={(e) => setContentType(e.target.value)}
              placeholder="post, article, thread, video"
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Topics (comma-separated)
            </label>
            <input
              type="text"
              value={topicsText}
              onChange={(e) => setTopicsText(e.target.value)}
              placeholder="AI Workflow Automation, Product-Led Growth"
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Publication Date
            </label>
            <input
              type="date"
              value={publishedAt}
              onChange={(e) => setPublishedAt(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">Summary / Hook</label>
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="One-line takeaway or hook"
            className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">Content Body *</label>
          <textarea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Paste full post copy, outline, or script..."
            className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
            required
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            External URL (optional)
          </label>
          <input
            type="url"
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-brand-purple"
          />
        </div>

        <div className="rounded-xl border border-slate-800 bg-navy-950/50 p-3.5">
          <p className="mb-2.5 text-xs font-semibold text-slate-300">
            Performance Metrics (leave Engagement % blank to auto-calculate)
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: "Views", val: views, set: setViews },
              { label: "Impressions", val: impressions, set: setImpressions },
              { label: "Likes", val: likes, set: setLikes },
              { label: "Comments", val: comments, set: setComments },
              { label: "Shares", val: shares, set: setShares },
              { label: "Clicks", val: clicks, set: setClicks },
            ].map((f) => (
              <div key={f.label}>
                <label className="mb-1 block text-[11px] text-slate-400">{f.label}</label>
                <input
                  type="number"
                  min={0}
                  value={f.val}
                  onChange={(e) => f.set(e.target.value)}
                  className="w-full rounded-lg border border-slate-700/80 bg-navy-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-brand-purple"
                />
              </div>
            ))}
            <div className="col-span-2">
              <label className="mb-1 block text-[11px] text-slate-400">
                Engagement Rate % (optional)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={engagementRate}
                onChange={(e) => setEngagementRate(e.target.value)}
                placeholder="Auto"
                className="w-full rounded-lg border border-slate-700/80 bg-navy-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-brand-purple"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 border-t border-slate-800/80 pt-4">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {initialContent ? "Save Changes" : "Save Content"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
