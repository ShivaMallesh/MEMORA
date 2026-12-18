"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bot,
  Database,
  ExternalLink,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { Badge, PlatformBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatDateShort, formatNumber, formatPercent } from "@/lib/format";
import type { ContentItem } from "@/types/memora";

export function ContentDetailDrawer({
  item,
  onClose,
  onEdit,
  onDelete,
}: {
  item: ContentItem | null;
  onClose: () => void;
  onEdit: (item: ContentItem) => void;
  onDelete: (item: ContentItem) => void;
}) {
  return (
    <AnimatePresence>
      {item && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm"
          />
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
            className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-navy-900 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-5">
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <PlatformBadge platform={item.platform} />
                  <StatusBadge status={item.status} />
                  <Badge className="text-slate-400">{item.content_type}</Badge>
                </div>
                <h2 className="text-base font-semibold leading-snug text-white">
                  {item.title}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Published: {formatDateShort(item.published_at || item.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close detail view"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Semantic Memory Index Status */}
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-navy-950/60 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Database className="h-4 w-4 text-purple-400" />
                  <div>
                    <p className="text-xs font-medium text-slate-200">
                      Semantic pgvector Memory
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {item.is_embedded
                        ? "Vector embedding stored and searchable by LangGraph agent."
                        : "Pending embedding (configure OPENAI_API_KEY and backfill in Settings)."}
                    </p>
                  </div>
                </div>
                <Badge
                  className={
                    item.is_embedded
                      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/15 text-amber-300"
                  }
                >
                  {item.is_embedded ? "Indexed" : "Pending"}
                </Badge>
              </div>

              {/* Metrics Grid */}
              <div>
                <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Performance Metrics
                </h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { label: "Views", value: formatNumber(item.metrics?.views) },
                    { label: "Engagement", value: formatPercent(item.metrics?.engagement_rate) },
                    { label: "Likes", value: formatNumber(item.metrics?.likes) },
                    { label: "Comments", value: formatNumber(item.metrics?.comments) },
                    { label: "Shares", value: formatNumber(item.metrics?.shares) },
                    { label: "Clicks", value: formatNumber(item.metrics?.clicks) },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="rounded-xl border border-slate-800/80 bg-navy-950/50 p-3"
                    >
                      <p className="text-[11px] text-slate-400">{m.label}</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-white">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Topics */}
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Tagged Topics
                </h3>
                {item.topics.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {item.topics.map((t) => (
                      <Badge key={t.id} className="border-purple-500/25 bg-purple-500/10 text-purple-200">
                        {t.name}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No topics assigned.</p>
                )}
              </div>

              {item.summary && (
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Summary / Hook
                  </h3>
                  <p className="rounded-xl border border-slate-800/80 bg-navy-950/40 p-3.5 text-sm text-slate-200">
                    {item.summary}
                  </p>
                </div>
              )}

              <div>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Content Copy
                </h3>
                <div className="whitespace-pre-wrap rounded-xl border border-slate-800/80 bg-navy-950/40 p-4 text-sm leading-relaxed text-slate-300">
                  {item.body}
                </div>
              </div>

              {item.external_url && (
                <a
                  href={item.external_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View Published URL
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 px-6 py-4">
              <Link
                href={`/assistant?prompt=${encodeURIComponent(
                  `Analyze and suggest a high-performing follow-up or repurpose angle for "${item.title}"`
                )}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/15 px-3.5 text-xs font-medium text-purple-200 transition hover:bg-purple-500/25"
              >
                <Bot className="h-3.5 w-3.5" />
                Repurpose with AI
              </Link>
              <div className="flex items-center gap-2">
                <Button variant="danger" size="sm" onClick={() => onDelete(item)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
                <Button variant="secondary" size="sm" onClick={() => onEdit(item)}>
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
