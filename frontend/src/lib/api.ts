
import type {
  AssistantMode,
  BrandProfile,
  BrandProfileInput,
  CalendarEvent,
  CalendarEventInput,
  ChatResponse,
  ChatSession,
  ChatSessionDetail,
  ContentCreateInput,
  ContentIdea,
  ContentItem,
  ContentListResponse,
  DashboardSummary,
  GapAnalysis,
  GroqTestResult,
  HindsightOverviewResponse,
  HindsightSearchResponse,
  HindsightTestResult,
  MemorySearchResponse,
  PerformanceAnalytics,
  ReasoningTrace,
  SystemStatus,
  TokenResponse,
  User,
  WeeklyPlanResponse,
} from "@/types/memora";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

const TOKEN_KEY = "memora_access_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  code?: string;
  instructions?: string[];

  constructor(message: string, status: number, code?: string, instructions?: string[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.instructions = instructions;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});

  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      "Unable to reach MEMORA backend API. Ensure FastAPI is running on " + API_BASE,
      0
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    data = await response.json();
  }

  if (!response.ok) {
    const errObj = data as {
      detail?: string | { code?: string; message?: string; instructions?: string[] };
    } | null;

    if (
      response.status === 401 &&
      !path.includes("/auth/login") &&
      !path.includes("/auth/register")
    ) {
      clearStoredToken();
    }

    if (errObj && typeof errObj.detail === "object" && errObj.detail !== null) {
      throw new ApiError(
        errObj.detail.message || "Request failed",
        response.status,
        errObj.detail.code,
        errObj.detail.instructions
      );
    }

    throw new ApiError(
      (errObj && typeof errObj.detail === "string" && errObj.detail) ||
        `Request failed (${response.status})`,
      response.status
    );
  }

  return data as T;
}

export const api = {
  auth: {
    register: (payload: { email: string; full_name: string; password: string }) =>
      request<TokenResponse>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    login: (payload: { email: string; password: string }) =>
      request<TokenResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    me: () => request<User>("/api/auth/me"),

    updateMe: (payload: { full_name: string }) =>
      request<User>("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),

    changePassword: (payload: { current_password: string; new_password: string }) =>
      request<{ message: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  },

  content: {
    list: (params?: { search?: string; platform?: string; status?: string; topic?: string }) => {
      const qs = new URLSearchParams();

      if (params?.search) qs.set("search", params.search);
      if (params?.platform && params.platform !== "all") qs.set("platform", params.platform);
      if (params?.status && params.status !== "all") qs.set("status", params.status);
      if (params?.topic) qs.set("topic", params.topic);

      const query = qs.toString();
      return request<ContentListResponse>(`/api/content${query ? `?${query}` : ""}`);
    },

    get: (id: string) => request<ContentItem>(`/api/content/${id}`),

    create: (payload: ContentCreateInput) =>
      request<ContentItem>("/api/content", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    update: (id: string, payload: Partial<ContentCreateInput>) =>
      request<ContentItem>(`/api/content/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),

    remove: (id: string) =>
      request<void>(`/api/content/${id}`, {
        method: "DELETE",
      }),
  },

  analytics: {
    dashboard: () => request<DashboardSummary>("/api/analytics/dashboard"),

    performance: (params?: {
      date_range?: string;
      platform?: string;
      start_date?: string;
      end_date?: string;
    }) => {
      const qs = new URLSearchParams();

      if (params?.date_range) qs.set("date_range", params.date_range);
      if (params?.platform && params.platform !== "all") qs.set("platform", params.platform);
      if (params?.start_date) qs.set("start_date", params.start_date);
      if (params?.end_date) qs.set("end_date", params.end_date);

      const query = qs.toString();
      return request<PerformanceAnalytics>(
        `/api/analytics/performance${query ? `?${query}` : ""}`
      );
    },
  },

  gaps: {
    get: () => request<GapAnalysis>("/api/gaps"),

    generateRecommendations: () =>
      request<GapAnalysis>("/api/gaps/recommendations", { method: "POST" }),
  },

  brand: {
    get: () => request<BrandProfile | null>("/api/brand"),

    upsert: (payload: BrandProfileInput) =>
      request<BrandProfile>("/api/brand", {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
  },

  assistant: {
    listSessions: () => request<ChatSession[]>("/api/assistant/sessions"),

    createSession: (payload: { title: string; mode: AssistantMode }) =>
      request<ChatSession>("/api/assistant/sessions", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    getSession: (id: string) =>
      request<ChatSessionDetail>(`/api/assistant/sessions/${id}`),

    deleteSession: (id: string) =>
      request<void>(`/api/assistant/sessions/${id}`, { method: "DELETE" }),

    chat: (payload: { session_id?: string | null; message: string; mode: AssistantMode }) =>
      request<ChatResponse>("/api/assistant/chat", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    generateIdeas: (payload: { focus_topic?: string; platform?: string; count?: number }) =>
      request<{ ideas: ContentIdea[]; reasoning_trace: ReasoningTrace }>(
        "/api/assistant/ideas",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      ),

    searchMemory: (payload: { query: string; limit?: number }) =>
      request<MemorySearchResponse>("/api/assistant/memory/search", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    hindsightOverview: () =>
      request<HindsightOverviewResponse>("/api/assistant/hindsight/overview"),

    searchHindsight: (payload: {
      query: string;
      limit?: number;
      include_reflection?: boolean;
    }) =>
      request<HindsightSearchResponse>("/api/assistant/hindsight/search", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  },

  calendar: {
    list: (params?: { start?: string; end?: string; platform?: string; status?: string }) => {
      const qs = new URLSearchParams();

      if (params?.start) qs.set("start", params.start);
      if (params?.end) qs.set("end", params.end);
      if (params?.platform && params.platform !== "all") qs.set("platform", params.platform);
      if (params?.status && params.status !== "all") qs.set("status", params.status);

      const query = qs.toString();
      return request<CalendarEvent[]>(`/api/calendar${query ? `?${query}` : ""}`);
    },

    create: (payload: CalendarEventInput) =>
      request<CalendarEvent>("/api/calendar", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    update: (id: string, payload: Partial<CalendarEventInput>) =>
      request<CalendarEvent>(`/api/calendar/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),

    remove: (id: string) =>
      request<void>(`/api/calendar/${id}`, { method: "DELETE" }),

    aiPlan: (payload: {
      week_start: string;
      posts_per_week: number;
      focus_platforms: string[];
      goal?: string;
      commit_to_calendar: boolean;
    }) =>
      request<WeeklyPlanResponse>("/api/calendar/ai-plan", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  },

  settings: {
    status: () => request<SystemStatus>("/api/settings/status"),

    testGroq: () =>
      request<GroqTestResult>("/api/settings/test-groq", { method: "POST" }),

    testHindsight: () =>
      request<HindsightTestResult>("/api/settings/test-hindsight", { method: "POST" }),

    backfillEmbeddings: () =>
      request<{ processed: number; embedded: number; skipped: number; message: string }>(
        "/api/settings/backfill-embeddings",
        { method: "POST" }
      ),

    seedStarter: () =>
      request<{ message: string; contents_created: number; calendar_events_created: number }>(
        "/api/settings/seed-starter",
        { method: "POST" }
      ),

    resetWorkspace: () =>
      request<{ message: string }>("/api/settings/workspace-data", { method: "DELETE" }),
  },
};
