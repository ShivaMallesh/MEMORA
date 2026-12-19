
export type Platform =
  | "LinkedIn"
  | "X"
  | "Blog"
  | "YouTube"
  | "Newsletter"
  | "Instagram"
  | "TikTok";

export type ContentStatus = "draft" | "scheduled" | "published" | "archived";

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface BrandProfile {
  id: string;
  user_id: string;
  brand_name: string;
  industry: string;
  target_audience: string;
  tone_of_voice: string;
  writing_guidelines: string;
  content_pillars: string[];
  avoid_topics: string[];
  sample_copy: string;
  completeness_score: number;
  created_at: string;
  updated_at: string;
}

export interface BrandProfileInput {
  brand_name: string;
  industry: string;
  target_audience: string;
  tone_of_voice: string;
  writing_guidelines: string;
  content_pillars: string[];
  avoid_topics: string[];
  sample_copy: string;
}

export interface TopicTag {
  id: string;
  name: string;
  slug: string;
  category: string;
}

export interface ContentMetrics {
  id?: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
  impressions: number;
  engagement_rate: number;
  recorded_at?: string;
  updated_at?: string;
}

export interface ContentItem {
  id: string;
  user_id: string;
  title: string;
  body: string;
  summary: string;
  platform: Platform;
  status: ContentStatus;
  content_type: string;
  external_url?: string | null;
  published_at?: string | null;
  created_at: string;
  updated_at: string;
  topics: TopicTag[];
  metrics: ContentMetrics | null;
  is_embedded: boolean;
}

export interface ContentCreateInput {
  title: string;
  body: string;
  summary: string;
  platform: Platform;
  status: ContentStatus;
  content_type: string;
  external_url?: string | null;
  published_at?: string | null;
  topics: string[];
  metrics?: {
    views: number;
    likes: number;
    comments: number;
    shares: number;
    clicks: number;
    impressions: number;
    engagement_rate?: number | null;
  };
}

export interface ContentListResponse {
  items: ContentItem[];
  total: number;
}

export interface ContentSnippet {
  id: string;
  title: string;
  platform: string;
  status: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  engagement_rate: number;
  published_at?: string | null;
  topics: string[];
}

export interface EngagementTrendPoint {
  date: string;
  label: string;
  avg_engagement: number;
  total_views: number;
  posts_count: number;
}

export interface PlatformStat {
  platform: string;
  posts_count: number;
  published_count: number;
  avg_engagement: number;
  total_views: number;
  total_interactions: number;
}

export interface TopicStat {
  topic: string;
  posts_count: number;
  avg_engagement: number;
  total_views: number;
  last_published_at?: string | null;
}

export interface ActivityItem {
  id: string;
  type: "content" | "calendar" | "chat" | "brand";
  title: string;
  subtitle: string;
  timestamp: string;
  status?: string | null;
}

export interface DashboardSummary {
  total_content: number;
  total_published: number;
  total_drafts: number;
  total_scheduled: number;
  avg_engagement: number;
  total_views: number;
  total_interactions: number;
  top_performing_content: ContentSnippet | null;
  engagement_trend: EngagementTrendPoint[];
  platform_breakdown: PlatformStat[];
  recent_activity: ActivityItem[];
  has_brand_profile: boolean;
  openai_configured: boolean;
  embedded_count: number;
  hindsight_connected?: boolean;
  hindsight_bank_id?: string;
  hindsight_total_memories?: number;
}

export interface PerformanceAnalytics {
  date_range: string;
  total_records: number;
  avg_engagement: number;
  total_views: number;
  total_likes: number;
  total_comments: number;
  total_shares: number;
  engagement_trend: EngagementTrendPoint[];
  platform_comparison: PlatformStat[];
  top_topics: TopicStat[];
  top_performing: ContentSnippet[];
  underperforming: ContentSnippet[];
}

export interface TopicCoverageItem {
  topic: string;
  post_count: number;
  avg_engagement: number;
  total_views: number;
  last_published_at?: string | null;
  days_since_last?: number | null;
  status: "covered" | "repeated" | "low_coverage" | "missing";
  reason: string;
}

export interface GapRecommendation {
  topic: string;
  suggested_title: string;
  recommended_platform: string;
  angle: string;
  rationale: string;
  priority: "high" | "medium";
}

export interface GapAnalysis {
  total_content_analyzed: number;
  total_unique_topics: number;
  brand_pillars_count: number;
  covered_topics: TopicCoverageItem[];
  repeated_topics: TopicCoverageItem[];
  low_coverage_topics: TopicCoverageItem[];
  missing_topics: TopicCoverageItem[];
  ai_recommendations: GapRecommendation[];
  ai_configured: boolean;
  ai_error?: string | null;
}

export interface RetrievedMemoryItem {
  content_id: string;
  title: string;
  platform: string;
  engagement_rate: number;
  views: number;
  similarity: number;
  topics: string[];
  published_at?: string | null;
}

export interface HindsightMemoryItem {
  id: string;
  text: string;
  type: string;
  context?: string | null;
  entities: string[];
  tags: string[];
  mentioned_at?: string | null;
  document_id?: string | null;
  scores?: Record<string, number | null> | null;
  recall_origin?: string | null;
  source: string;
}

export interface HindsightRetentionStatus {
  retained: boolean;
  status: string;
  bank_id: string;
  items_count: number;
  operation_id?: string | null;
  error?: string | null;
  reason?: string | null;
}

export interface HindsightOperationItem {
  id: string;
  source: string;
  operation_type: string;
  status: string;
  items_count: number;
  summary: string;
  error?: string | null;
  timestamp?: string | null;
}

export interface ContentIdea {
  title: string;
  platform: string;
  topic: string;
  hook: string;
  outline: string;
  rationale: string;
}

export interface ReasoningTrace {
  intent: string;
  search_query: string;
  retrieved_memories: RetrievedMemoryItem[];
  memory_retrieval_mode?: string;
  hindsight_bank_id?: string | null;
  hindsight_status?: string;
  hindsight_error?: string | null;
  hindsight_memories?: HindsightMemoryItem[];
  hindsight_memory_count?: number;
  hindsight_reflection?: string | null;
  hindsight_reflection_used?: boolean;
  hindsight_reflection_based_on?: Array<{
    id?: string;
    text: string;
    type?: string;
    context?: string | null;
    tags?: string[];
  }>;
  hindsight_retention?: HindsightRetentionStatus | null;
  performance_signals: {
    total_records?: number;
    avg_engagement?: number;
    total_views?: number;
    top_platforms?: string[];
  };
  topic_gaps: {
    covered?: string[];
    repeated?: Array<{ topic: string; count: number; reason: string }>;
    low_coverage?: Array<{ topic: string; count: number; reason: string }>;
    missing_pillars?: Array<{ topic: string; reason: string }>;
  };
  brand_voice_applied: {
    configured?: boolean;
    brand_name?: string;
    tone_of_voice?: string;
    pillars_count?: number;
  };
  explanation_steps: string[];
  ideas: ContentIdea[];
  model?: string | null;
}

export type AssistantMode = "strategy" | "ideas" | "audit" | "repurpose";

export interface ChatSession {
  id: string;
  user_id: string;
  title: string;
  mode: AssistantMode;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  reasoning_trace?: ReasoningTrace | null;
  created_at: string;
}

export interface ChatSessionDetail extends ChatSession {
  messages: ChatMessage[];
}

export interface ChatResponse {
  session: ChatSession;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
  hindsight_retention?: HindsightRetentionStatus | null;
}

export interface MemorySearchResponse {
  query: string;
  source?: string;
  mode: "semantic_pgvector" | "structured_fallback";
  results: RetrievedMemoryItem[];
  note?: string | null;
}

export interface HindsightOverviewResponse {
  configured: boolean;
  connected: boolean;
  api_url: string;
  api_version?: string | null;
  bank_id: string;
  bank_exists: boolean;
  total_memories: number;
  total_documents: number;
  total_observations: number;
  nodes_by_fact_type: Record<string, number>;
  pending_operations: number;
  failed_operations: number;
  last_memory_write_at?: string | null;
  last_consolidated_at?: string | null;
  memories: HindsightMemoryItem[];
  recent_operations: HindsightOperationItem[];
  error?: string | null;
}

export interface HindsightSearchResponse {
  source: string;
  bank_id: string;
  query: string;
  connected: boolean;
  results: HindsightMemoryItem[];
  reflection?: string | null;
  reflection_abstained?: boolean | null;
  reflection_based_on: Array<{
    id?: string;
    text: string;
    type?: string;
    context?: string | null;
    tags?: string[];
  }>;
  error?: string | null;
}

export type CalendarStatus = "planned" | "in_progress" | "scheduled" | "published";

export interface CalendarEvent {
  id: string;
  user_id: string;
  content_id?: string | null;
  title: string;
  description: string;
  platform: string;
  topic_name: string;
  scheduled_for: string;
  status: CalendarStatus;
  ai_generated: boolean;
  rationale: string;
  created_at: string;
  updated_at: string;
}

export interface CalendarEventInput {
  title: string;
  description: string;
  platform: string;
  topic_name: string;
  scheduled_for: string;
  status: CalendarStatus;
  content_id?: string | null;
  ai_generated?: boolean;
  rationale?: string;
}

export interface PlannedSlot {
  title: string;
  description: string;
  platform: string;
  topic_name: string;
  scheduled_for: string;
  rationale: string;
}

export interface WeeklyPlanResponse {
  slots: PlannedSlot[];
  committed_events: CalendarEvent[];
  reasoning_summary: string;
}

export interface SystemStatus {
  app_name: string;
  environment: string;
  database_connected: boolean;
  pgvector_enabled: boolean;
  database_error?: string | null;
  groq_configured: boolean;
  groq_chat_model: string;
  masked_groq_key?: string | null;
  hindsight_configured?: boolean;
  hindsight_connected?: boolean;
  hindsight_api_url?: string;
  hindsight_bank_id?: string;
  hindsight_total_memories?: number;
  hindsight_error?: string | null;
  openai_embedding_configured: boolean;
  openai_embedding_model: string;
  total_user_contents: number;
  embedded_contents_count: number;
  missing_embeddings_count: number;
  setup_instructions: string[];
}

export interface GroqTestResult {
  ok: boolean;
  message: string;
  model?: string | null;
  embedding_dimensions?: number | null;
}

export interface HindsightTestResult {
  ok: boolean;
  message: string;
  bank_id: string;
  api_version?: string | null;
  total_memories: number;
}
