import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(num: number | undefined | null): string {
  const n = Number(num || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function formatPercent(val: number | undefined | null): string {
  const n = Number(val || 0);
  return `${n.toFixed(2)}%`;
}

export function formatDateShort(iso?: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTimeShort(iso?: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatRelativeTime(iso: string): string {
  const dt = new Date(iso);
  const diffMs = Date.now() - dt.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return formatDateShort(iso);
}

export const PLATFORMS = [
  "LinkedIn",
  "X",
  "Blog",
  "YouTube",
  "Newsletter",
  "Instagram",
  "TikTok",
] as const;

export const PLATFORM_COLORS: Record<string, string> = {
  LinkedIn: "bg-blue-500/15 text-blue-300 border-blue-500/30",
  X: "bg-slate-500/20 text-slate-200 border-slate-500/35",
  Blog: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  YouTube: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  Newsletter: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  Instagram: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30",
  TikTok: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
};

export const STATUS_COLORS: Record<string, string> = {
  published: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  scheduled: "bg-blue-500/15 text-blue-300 border-blue-500/30",
  in_progress: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  planned: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  draft: "bg-slate-600/25 text-slate-300 border-slate-500/30",
  archived: "bg-slate-700/25 text-slate-400 border-slate-600/30",
};
