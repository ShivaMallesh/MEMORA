"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  BarChart3,
  Bot,
  CalendarDays,
  Compass,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  Plus,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/format";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/library", label: "Content Library", icon: Library },
  { href: "/analytics", label: "Performance", icon: BarChart3 },
  { href: "/gaps", label: "Gap Analysis", icon: Compass },
  { href: "/brand-voice", label: "Brand Voice", icon: Sparkles },
  { href: "/assistant", label: "AI Assistant", icon: Bot },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-950">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-violet to-brand-blue shadow-glow">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <p className="text-xs font-medium tracking-wider text-slate-400">
            INITIALIZING MEMORA...
          </p>
        </div>
      </div>
    );
  }

  const initials = user.full_name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-navy-900/95 px-3.5 py-5">
      <div>
        <Link href="/" className="mb-7 flex items-center gap-2.5 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-violet to-brand-blue shadow-glow">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <div>
            <span className="block text-sm font-semibold tracking-tight text-white">
              MEMORA
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-widest text-slate-400">
              Strategy Agent
            </span>
          </div>
        </Link>

        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition duration-150",
                  active
                    ? "bg-purple-500/15 text-white"
                    : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                )}
              >
                {active && (
                  <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-brand-purple" />
                )}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition",
                    active ? "text-purple-400" : "text-slate-500 group-hover:text-slate-300"
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-slate-800/80 pt-4">
        <Link
          href="/assistant"
          className="flex items-center justify-center gap-2 rounded-xl border border-purple-500/30 bg-gradient-to-r from-brand-violet/20 to-brand-blue/20 px-3 py-2.5 text-xs font-medium text-purple-100 transition hover:border-purple-400/50 hover:brightness-110"
        >
          <Bot className="h-3.5 w-3.5 text-purple-300" />
          Open AI Strategist
        </Link>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-navy-950/60 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs font-semibold text-purple-300">
              {initials || "M"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-200">
                {user.full_name}
              </p>
              <p className="truncate text-[10px] text-slate-500">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              router.replace("/login");
            }}
            title="Sign out"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-navy-950 text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/80 lg:block">
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
          />
          <div className="relative z-10 h-full w-64 border-r border-slate-800">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-800/70 bg-navy-950/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-slate-800 bg-navy-900 p-2 text-slate-300 hover:text-white lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-slate-400">{subtitle}</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {actions}
              {!actions && (
                <Link
                  href="/library?new=1"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5 text-purple-400" />
                  New Content
                </Link>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
