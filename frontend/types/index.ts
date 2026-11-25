export interface Job {
  id: number;
  title: string;
  company: string;
  location: string;
  salary?: string | null;
  employment_type?: string | null;
  remote_type?: string | null;
  source: string;
  post_time?: string | null;
  apply_link: string;
  description?: string | null;
  skills: string[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface JobStats {
  total_jobs: number;
  new_jobs_this_week: number;
  platforms: number;
  by_source: Record<string, number>;
}

export interface JobQuery {
  skip?: number;
  limit?: number;
  search?: string;
  location?: string;
  source?: string;
  employment_type?: string;
  remote_type?: string;
  sort_by?: string;
  order?: "asc" | "desc";
}

export interface JobListResult {
  items: Job[];
  total: number;
}

export interface AIStatus {
  configured: boolean;
  base_url: string;
  model: string;
  key_hint?: string | null;
  provider: string;
}

export interface ProviderPreset {
  id: string;
  label: string;
  base_url: string;
  model: string;
  free: boolean;
  note?: string;
  docs?: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  free: boolean;
  context?: number | null;
  structured_output?: boolean | null;
}

export interface ModelCatalog {
  base_url: string;
  models: ModelInfo[];
  source: "live" | "fallback";
  error?: string | null;
}

export interface ScrapeSourceResult {
  ok: boolean;
  error: string | null;
  fetched: number;
  inserted: number;
  skipped: number;
  filtered?: number;
}

export interface RefreshResult {
  results: Record<string, ScrapeSourceResult>;
  total: number;
}

export interface AIMatchResult {
  job_id: number;
  score: number;
  reasons: string[];
  missing_skills: string[];
  skill_match?: number | null;
  experience_match?: number | null;
  location_match?: number | null;
  industry_match?: number | null;
  education_match?: number | null;
  why_suitable?: string | null;
  why_not_suitable?: string | null;
  interview_probability?: number | null;
  offer_probability?: number | null;
  summary?: string | null;
  model?: string | null;
  cached: boolean;
  created_at?: string | null;
}

export interface AIConfigInput {
  api_key?: string;
  base_url?: string;
  model?: string;
}

export interface AnalyticsBucket {
  key: string;
  label: string;
  count: number;
  share: number;
  color?: string;
  categories?: Record<string, number>;
}

export interface AnalyticsTimelinePoint {
  date: string;
  count: number;
}

export interface JobAnalytics {
  total: number;
  generated_at: string;
  newest_post?: string | null;
  sources: AnalyticsBucket[];
  regions: AnalyticsBucket[];
  categories: AnalyticsBucket[];
  seniority: AnalyticsBucket[];
  employment_types: AnalyticsBucket[];
  remote_types: AnalyticsBucket[];
  companies: { name: string; count: number }[];
  timeline: AnalyticsTimelinePoint[];
  timeline_total: number;
}
