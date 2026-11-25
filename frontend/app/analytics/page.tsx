"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Building2,
  Globe2,
  Layers,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { DonutChart } from "@/components/charts/DonutChart";
import { HBarChart } from "@/components/charts/HBarChart";
import { api, ApiError } from "@/lib/api";
import type { JobAnalytics } from "@/types";

const CATEGORY_ORDER = ["engineer", "support", "test", "data", "other"];

const CATEGORY_TABLE_LABELS: Record<string, string> = {
  engineer: "Engineer",
  support: "Support",
  test: "Test / QA",
  data: "Data / AI",
  other: "Other",
};

function Kpi({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-semibold tabular-nums">{value}</div>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function Panel({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-4">
        <div>
          <CardTitle className="text-base font-semibold">{title}</CardTitle>
          {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default function AnalyticsPage() {
  const [data, setData] = useState<JobAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.jobs.analytics());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load analytics, please try again");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const weekly = useMemo(
    () => (data ? data.timeline.slice(-7).reduce((sum, item) => sum + item.count, 0) : 0),
    [data]
  );

  const entryShare = useMemo(() => {
    if (!data || !data.total) return 0;
    const entry = data.seniority.find((item) => item.key === "entry")?.count ?? 0;
    return Math.round((entry / data.total) * 100);
  }, [data]);

  const categoryBuckets = useMemo(() => {
    if (!data) return [];
    return data.categories
      .slice()
      .sort((a, b) => CATEGORY_ORDER.indexOf(a.key) - CATEGORY_ORDER.indexOf(b.key));
  }, [data]);

  const maxCell = useMemo(() => {
    if (!data) return 1;
    let peak = 1;
    data.sources.forEach((source) => {
      Object.values(source.categories ?? {}).forEach((value) => {
        peak = Math.max(peak, value);
      });
    });
    return peak;
  }, [data]);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="ml-64 flex-1 p-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 flex items-start justify-between gap-6">
            <div>
              <h1 className="mb-2 flex items-center gap-2 text-3xl font-bold">
                <BarChart3 className="h-7 w-7 text-primary" />
                Analytics
              </h1>
              <p className="max-w-2xl text-muted-foreground">
                The current job pool broken down by platform, region and role type. Powered by live
                SEEK, LinkedIn and SJS scrapes, entry-level and unspecified seniority only.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={load}
                className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
              <Link
                href="/jobs"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:opacity-90"
              >
                Browse jobs
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {error && (
            <div className="mb-6 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={load} className="underline underline-offset-2">
                Retry
              </button>
            </div>
          )}

          <div className="mb-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            <Kpi
              label="Total jobs"
              value={loading ? "—" : data?.total ?? 0}
              hint={data ? `${data.timeline_total} added in the last 14 days` : undefined}
              icon={Layers}
            />
            <Kpi
              label="Added in 7 days"
              value={loading ? "—" : weekly}
              hint={data?.newest_post ? `Newest posting ${data.newest_post.slice(0, 10)}` : undefined}
              icon={Sparkles}
            />
            <Kpi
              label="Regions covered"
              value={loading ? "—" : data?.regions.filter((r) => r.key !== "unknown").length ?? 0}
              hint={data ? `${data.sources.length} platforms scraped` : undefined}
              icon={Globe2}
            />
            <Kpi
              label="Explicitly entry-level"
              value={loading ? "—" : `${entryShare}%`}
              hint="Titles containing Junior / Graduate / Intern"
              icon={Building2}
            />
          </div>

          <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Panel
              title="Posting trend"
              subtitle="Grouped by posting date, last 14 days"
              className="lg:col-span-2"
              action={
                <Badge className="bg-primary/15 text-primary">
                  {data?.timeline_total ?? 0} total
                </Badge>
              }
            >
              {loading || !data ? (
                <div className="h-[170px] animate-pulse rounded bg-white/5" />
              ) : (
                <ColumnChart data={data.timeline} />
              )}
            </Panel>

            <Panel title="Jobs per platform" subtitle="Share of scraped postings">
              {loading || !data ? (
                <div className="h-[190px] animate-pulse rounded bg-white/5" />
              ) : (
                <DonutChart
                  data={data.sources.map((item) => ({
                    key: item.key,
                    label: item.label,
                    count: item.count,
                    color: item.color ?? "#64748b",
                  }))}
                  centerLabel="Jobs"
                />
              )}
            </Panel>
          </div>

          <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Panel title="Role type" subtitle="Support / Test / Engineer / Data">
              {loading || !data ? (
                <div className="h-[190px] animate-pulse rounded bg-white/5" />
              ) : (
                <DonutChart
                  data={categoryBuckets.map((item) => ({
                    key: item.key,
                    label: item.label,
                    count: item.count,
                    color: item.color ?? "#64748b",
                  }))}
                  centerLabel="Roles"
                />
              )}
            </Panel>

            <Panel title="Regional spread" subtitle="Normalised to the 16 NZ regions" className="lg:col-span-2">
              {loading || !data ? (
                <div className="h-[190px] animate-pulse rounded bg-white/5" />
              ) : (
                <HBarChart
                  data={data.regions.map((item, index) => ({
                    key: item.key,
                    label: item.label,
                    count: item.count,
                    color: [
                      "#2563eb",
                      "#3b82f6",
                      "#60a5fa",
                      "#93c5fd",
                      "#0ea5e9",
                      "#38bdf8",
                      "#7dd3fc",
                      "#94a3b8",
                    ][Math.min(index, 7)],
                  }))}
                  showShare
                />
              )}
            </Panel>
          </div>

          <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Panel
              title="Platform × role type"
              subtitle="Darker means more jobs"
              className="lg:col-span-2"
            >
              {loading || !data ? (
                <div className="h-[180px] animate-pulse rounded bg-white/5" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                        <th className="pb-2 text-left font-medium">Platform</th>
                        {CATEGORY_ORDER.map((key) => (
                          <th key={key} className="pb-2 text-center font-medium">
                            {CATEGORY_TABLE_LABELS[key]}
                          </th>
                        ))}
                        <th className="pb-2 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sources.map((source) => (
                        <tr key={source.key} className="border-t border-border/60">
                          <td className="py-2">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-sm"
                                style={{ backgroundColor: source.color ?? "#64748b" }}
                              />
                              {source.label}
                            </span>
                          </td>
                          {CATEGORY_ORDER.map((key) => {
                            const value = source.categories?.[key] ?? 0;
                            const alpha = value ? 0.12 + (value / maxCell) * 0.6 : 0;
                            return (
                              <td key={key} className="py-1 text-center">
                                <span
                                  className="inline-flex h-8 w-full min-w-[44px] items-center justify-center rounded tabular-nums"
                                  style={{
                                    backgroundColor: value
                                      ? `rgba(37, 99, 235, ${alpha.toFixed(2)})`
                                      : "rgba(148,163,184,0.06)",
                                    color: value ? "#e2e8f0" : "rgba(148,163,184,0.5)",
                                  }}
                                >
                                  {value}
                                </span>
                              </td>
                            );
                          })}
                          <td className="py-2 text-right font-medium tabular-nums">{source.count}</td>
                        </tr>
                      ))}
                      <tr className="border-t border-border">
                        <td className="py-2 text-muted-foreground">Total</td>
                        {CATEGORY_ORDER.map((key) => (
                          <td key={key} className="py-2 text-center font-medium tabular-nums">
                            {data.categories.find((item) => item.key === key)?.count ?? 0}
                          </td>
                        ))}
                        <td className="py-2 text-right font-semibold tabular-nums">{data.total}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel title="Employment type" subtitle="Full-time / Part-time / Contract / Internship">
              {loading || !data ? (
                <div className="h-[150px] animate-pulse rounded bg-white/5" />
              ) : (
                <HBarChart
                  data={data.employment_types.map((item) => ({
                    key: item.key,
                    label: item.label,
                    count: item.count,
                    color: "#60a5fa",
                  }))}
                  showShare
                  total={data.total}
                />
              )}
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Panel title="Top 8 hiring companies" subtitle="Undisclosed employers excluded">
              {loading || !data ? (
                <div className="h-[160px] animate-pulse rounded bg-white/5" />
              ) : data.companies.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  SJS never discloses the employer, so only SEEK and LinkedIn postings count here.
                </p>
              ) : (
                <HBarChart
                  data={data.companies.map((item, index) => ({
                    key: item.name,
                    label: item.name,
                    count: item.count,
                    color: index === 0 ? "#2563eb" : "rgba(96,165,250,0.75)",
                  }))}
                />
              )}
            </Panel>

            <Panel title="Work mode and seniority" subtitle="Remote / on-site, plus seniority signals in the title">
              {loading || !data ? (
                <div className="h-[160px] animate-pulse rounded bg-white/5" />
              ) : (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div>
                    <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">
                      Work mode
                    </p>
                    <HBarChart
                      data={data.remote_types.map((item) => ({
                        key: item.key,
                        label: item.label,
                        count: item.count,
                        color: "#14b8a6",
                      }))}
                    />
                  </div>
                  <div>
                    <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">
                      Seniority
                    </p>
                    <HBarChart
                      data={data.seniority.map((item) => ({
                        key: item.key,
                        label: item.label,
                        count: item.count,
                        color: item.key === "entry" ? "#22c55e" : "#64748b",
                      }))}
                    />
                  </div>
                </div>
              )}
            </Panel>
          </div>

          <p className="mt-6 text-xs text-muted-foreground">
            Method: locations are normalised from the raw location string to one of the 16 NZ regions;
            role type comes from title keywords (Engineer/Developer → Engineer, Support/Service Desk → Support,
            QA/Test → Test, Data/AI → Data). Senior and mid-level postings are dropped before they are stored.
          </p>
        </div>
      </main>
    </div>
  );
}
