"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Database,
  Eye,
  Filter,
  Library,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, PlatformBadge, StatusBadge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ContentFormModal } from "@/components/content/ContentFormModal";
import { ContentDetailDrawer } from "@/components/content/ContentDetailDrawer";
import { useToast } from "@/context/ToastContext";
import { api } from "@/lib/api";
import { formatDateShort, formatNumber, formatPercent, PLATFORMS } from "@/lib/format";
import type { ContentCreateInput, ContentItem } from "@/types/memora";

function LibraryInner() {
  const searchParams = useSearchParams();
  const { pushToast } = useToast();

  const [items, setItems] = useState<ContentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("all");
  const [status, setStatus] = useState("all");
  const [topicFilter, setTopicFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentItem | null>(null);
  const [prefill, setPrefill] = useState<Partial<ContentCreateInput> | null>(null);
  const [selectedItem, setSelectedItem] = useState<ContentItem | null>(null);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setEditingItem(null);
      setPrefill({
        title: searchParams.get("title") || "",
        platform: (searchParams.get("platform") as ContentCreateInput["platform"]) || "LinkedIn",
        topics: searchParams.get("topic") ? [searchParams.get("topic")!] : [],
        status: "draft",
      });
      setModalOpen(true);
    }
  }, [searchParams]);

  const fetchContent = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.content.list({
        search: search || undefined,
        platform,
        status,
        topic: topicFilter || undefined,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Failed to load content library",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [search, platform, status, topicFilter, pushToast]);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchContent();
    }, 180);
    return () => clearTimeout(t);
  }, [fetchContent]);

  const handleSave = async (payload: ContentCreateInput) => {
    if (editingItem) {
      const updated = await api.content.update(editingItem.id, payload);
      pushToast({ kind: "success", title: "Content updated" });
      if (selectedItem?.id === updated.id) setSelectedItem(updated);
    } else {
      await api.content.create(payload);
      pushToast({ kind: "success", title: "Content created & saved" });
    }
    setEditingItem(null);
    setPrefill(null);
    await fetchContent();
  };

  const handleDelete = async (item: ContentItem) => {
    if (!window.confirm(`Delete "${item.title}"? This removes it from analytics and memory.`)) {
      return;
    }
    try {
      await api.content.remove(item.id);
      pushToast({ kind: "success", title: "Content deleted" });
      if (selectedItem?.id === item.id) setSelectedItem(null);
      await fetchContent();
    } catch (err) {
      pushToast({
        kind: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  return (
    <AppShell
      title="Content Library"
      subtitle={`${total} persisted records with topic tagging and semantic memory status`}
      actions={
        <Button
          size="sm"
          onClick={() => {
            setEditingItem(null);
            setPrefill(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          New Content
        </Button>
      }
    >
      {/* Search & Filters Bar */}
      <Card className="mb-6 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, summaries, or copy..."
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-brand-purple"
            />
          </div>
          <div className="md:col-span-2">
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-200 outline-none focus:border-brand-purple"
            >
              <option value="all">All Platforms</option>
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 px-3 py-2 text-sm text-slate-200 outline-none focus:border-brand-purple"
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="scheduled">Scheduled</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="relative md:col-span-3">
            <Filter className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              placeholder="Filter by topic..."
              className="w-full rounded-xl border border-slate-700/80 bg-navy-950/70 py-2 pl-9 pr-3 text-sm text-slate-100 outline-none focus:border-brand-purple"
            />
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-panel h-20 animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Library}
          title="No matching content found"
          description="Add your published posts, articles, or drafts to feed MEMORA's analytics engine and pgvector semantic memory."
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Add First Content
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-slate-800/80 bg-navy-900/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Title & Topics</th>
                  <th className="px-4 py-3.5">Platform</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Views</th>
                  <th className="px-4 py-3.5 text-right">Engagement</th>
                  <th className="px-4 py-3.5">Memory</th>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    className="cursor-pointer transition hover:bg-slate-800/35"
                  >
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-100">{item.title}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {item.topics.slice(0, 3).map((t) => (
                          <Badge
                            key={t.id}
                            className="border-slate-700 bg-slate-800/80 text-[10px] text-slate-300"
                          >
                            {t.name}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <PlatformBadge platform={item.platform} />
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-xs text-slate-200">
                      {formatNumber(item.metrics?.views)}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-xs font-semibold text-emerald-300">
                      {formatPercent(item.metrics?.engagement_rate)}
                    </td>
                    <td className="px-4 py-4">
                      <Badge
                        className={
                          item.is_embedded
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : "border-slate-700 bg-slate-800/60 text-slate-400"
                        }
                      >
                        <Database className="h-2.5 w-2.5" />
                        {item.is_embedded ? "Embedded" : "Pending"}
                      </Badge>
                    </td>
                    <td className="px-4 py-4 font-mono text-xs text-slate-400">
                      {formatDateShort(item.published_at || item.created_at)}
                    </td>
                    <td
                      className="px-5 py-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          title="Inspect content"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
                            setPrefill(null);
                            setModalOpen(true);
                          }}
                          title="Edit content"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-purple-300"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          title="Delete content"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ContentFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
          setPrefill(null);
        }}
        initialContent={editingItem}
        prefill={prefill}
        onSubmit={handleSave}
      />

      <ContentDetailDrawer
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onEdit={(item) => {
          setSelectedItem(null);
          setEditingItem(item);
          setModalOpen(true);
        }}
        onDelete={handleDelete}
      />
    </AppShell>
  );
}

export default function ContentLibraryPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-navy-950" />}>
      <LibraryInner />
    </Suspense>
  );
}
