import type {
  AIConfigInput,
  AIMatchResult,
  AIStatus,
  Job,
  JobAnalytics,
  JobListResult,
  JobQuery,
  JobStats,
  ModelCatalog,
  ProviderPreset,
  RefreshResult,
} from "@/types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "request_failed") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type Detail = string | { code?: string; message?: string } | undefined;

function parseDetail(detail: Detail, fallback: string): { code: string; message: string } {
  if (typeof detail === "string") return { code: "request_failed", message: detail };
  if (detail && typeof detail === "object") {
    return {
      code: detail.code || "request_failed",
      message: detail.message || fallback,
    };
  }
  return { code: "request_failed", message: fallback };
}

async function request<T>(
  path: string,
  init?: RequestInit
): Promise<{ data: T; response: Response }> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      `Cannot reach the backend (${API_BASE_URL}), check that FastAPI is running`,
      0,
      "network_error"
    );
  }

  if (!response.ok) {
    let body: { detail?: Detail } | null = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const { code, message } = parseDetail(
      body?.detail,
      `Request failed (HTTP ${response.status})`
    );
    throw new ApiError(message, response.status, code);
  }

  if (response.status === 204) {
    return { data: undefined as T, response };
  }

  return { data: (await response.json()) as T, response };
}

function toQuery(params: object): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    if (typeof value !== "string" && typeof value !== "number") return;
    search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}

export const api = {
  jobs: {
    async list(query: JobQuery = {}): Promise<JobListResult> {
      const { data, response } = await request<Job[]>(`/jobs${toQuery(query)}`);
      const totalHeader = response.headers.get("X-Total-Count");
      const total = totalHeader ? Number(totalHeader) : data.length;
      return { items: data, total: Number.isFinite(total) ? total : data.length };
    },
    async get(id: number): Promise<Job> {
      const { data } = await request<Job>(`/jobs/${id}`);
      return data;
    },
    async stats(): Promise<JobStats> {
      const { data } = await request<JobStats>("/jobs/stats/summary");
      return data;
    },
    async analytics(): Promise<JobAnalytics> {
      const { data } = await request<JobAnalytics>("/jobs/stats/analytics");
      return data;
    },
    async refresh(input: {
      sources?: string[];
      keywords?: string;
      location?: string;
      limit?: number;
    }): Promise<RefreshResult> {
      const { data } = await request<RefreshResult>("/jobs/refresh", {
        method: "POST",
        body: JSON.stringify(input),
      });
      return data;
    },
  },
  ai: {
    async status(): Promise<AIStatus> {
      const { data } = await request<AIStatus>("/ai/config");
      return data;
    },
    async saveConfig(input: AIConfigInput): Promise<AIStatus> {
      const { data } = await request<AIStatus>("/ai/config", {
        method: "PUT",
        body: JSON.stringify(input),
      });
      return data;
    },
    async clearConfig(): Promise<AIStatus> {
      const { data } = await request<AIStatus>("/ai/config", { method: "DELETE" });
      return data;
    },
    async test(): Promise<{ ok: boolean; model: string; reply?: string }> {
      const { data } = await request<{ ok: boolean; model: string; reply?: string }>(
        "/ai/test",
        { method: "POST" }
      );
      return data;
    },
    async match(
      jobId: number,
      resumeText: string,
      force = false
    ): Promise<AIMatchResult> {
      const { data } = await request<AIMatchResult>("/ai/match", {
        method: "POST",
        body: JSON.stringify({ job_id: jobId, resume_text: resumeText, force }),
      });
      return data;
    },
    async analyses(jobId?: number): Promise<AIMatchResult[]> {
      const { data } = await request<AIMatchResult[]>(
        `/ai/analyses${toQuery({ job_id: jobId })}`
      );
      return data;
    },
    async providers(): Promise<ProviderPreset[]> {
      const { data } = await request<{ providers: ProviderPreset[] }>("/ai/providers");
      return data.providers;
    },
    async models(baseUrl?: string, refresh = false): Promise<ModelCatalog> {
      const { data } = await request<ModelCatalog>(
        `/ai/models${toQuery({ base_url: baseUrl, refresh: refresh ? "true" : undefined })}`
      );
      return data;
    },
  },
};
