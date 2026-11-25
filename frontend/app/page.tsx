"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Briefcase, CalendarDays, Layers, Sparkles } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";
import { getSourceBadgeColor, sourceLabel } from "@/lib/utils";
import type { AIStatus, Job, JobStats } from "@/types";

const EMPTY_STATS: JobStats = {
  total_jobs: 0,
  new_jobs_this_week: 0,
  platforms: 0,
  by_source: {},
};

export default function DashboardPage() {
  const [stats, setStats] = useState<JobStats>(EMPTY_STATS);
  const [latest, setLatest] = useState<Job[]>([]);
  const [ai, setAi] = useState<AIStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsResult, jobsResult, aiResult] = await Promise.all([
        api.jobs.stats(),
        api.jobs.list({ limit: 4, sort_by: "post_time", order: "desc" }),
        api.ai.status(),
      ]);
      setStats(statsResult);
      setLatest(jobsResult.items);
      setAi(aiResult);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load. Refresh to try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sources = Object.entries(stats.by_source);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 ml-64 p-8">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8 flex items-start justify-between gap-6">
            <div>
              <h1 className="text-3xl font-bold mb-2">Entry-Level IT Jobs</h1>
              <p className="text-muted-foreground max-w-2xl">
                Live postings from SEEK, LinkedIn and Student Job Search, with filtering, detail views and AI match analysis.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/analytics"
                className="inline-flex items-center whitespace-nowrap rounded-lg border border-border px-4 py-2 hover:bg-accent"
              >
                Analytics
              </Link>
              <Link
                href="/jobs"
                className="inline-flex items-center whitespace-nowrap rounded-lg bg-primary px-4 py-2 text-primary-foreground hover:opacity-90"
              >
                Browse jobs
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </div>
          </div>

          {error && (
            <div className="mb-6 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={load} className="underline underline-offset-2">
                Retry
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Total jobs</CardTitle>
                <Briefcase className="w-4 h-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{loading ? "—" : stats.total_jobs}</div>
                <p className="text-xs text-muted-foreground">All sources combined</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">New this week</CardTitle>
                <CalendarDays className="w-4 h-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {loading ? "—" : stats.new_jobs_this_week}
                </div>
                <p className="text-xs text-muted-foreground">By posting date, last 7 days</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Sources</CardTitle>
                <Layers className="w-4 h-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{loading ? "—" : stats.platforms}</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {sources.length === 0 && (
                    <span className="text-xs text-muted-foreground">No data yet</span>
                  )}
                  {sources.map(([source, count]) => (
                    <Badge key={source} className={getSourceBadgeColor(source)}>
                      {sourceLabel(source)} {count}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">AI matching</CardTitle>
                <Sparkles className="w-4 h-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {ai?.configured ? (
                  <>
                    <div className="text-2xl font-bold text-emerald-600">Enabled</div>
                    <p className="text-xs text-muted-foreground truncate">{ai.model}</p>
                  </>
                ) : (
                  <>
                    <div className="text-2xl font-bold text-amber-600">Not configured</div>
                    <Link
                      href="/settings"
                      className="text-xs text-primary underline underline-offset-2"
                    >
                      Add an API key
                    </Link>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Latest jobs</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
              ) : latest.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No jobs yet. Run a scrape to pull live postings.
                </p>
              ) : (
                <div className="divide-y">
                  {latest.map((job) => (
                    <Link
                      key={job.id}
                      href={`/jobs/${job.id}`}
                      className="flex items-center gap-4 py-3 first:pt-0 hover:bg-accent/40 rounded-lg px-2 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                        <Briefcase className="w-5 h-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{job.title}</p>
                        <p className="text-sm text-muted-foreground truncate">
                          {job.company} · {job.location}
                        </p>
                      </div>
                      <Badge className={getSourceBadgeColor(job.source)}>{sourceLabel(job.source)}</Badge>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
