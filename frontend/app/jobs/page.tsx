"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Filter, Loader2, RefreshCw, Search } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { JobTable } from "@/components/JobTable";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import type { Job, RefreshResult } from "@/types";

const SOURCES = ["seek", "linkedin", "sjs"];
const SOURCE_LABELS: Record<string, string> = {
  seek: "SEEK",
  linkedin: "LinkedIn",
  sjs: "SJS",
};
const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "internship"];
const PAGE_SIZES = [10, 20, 50];

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [sortBy, setSortBy] = useState("post_time");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [scraping, setScraping] = useState(false);
  const [scrapeResult, setScrapeResult] = useState<RefreshResult | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(0);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Deep links like /jobs?source=sjs from the analytics page.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const s = (params.get("source") ?? "").toLowerCase();
    if (SOURCES.includes(s)) setSource(s);
    const et = params.get("employment_type") ?? "";
    if (EMPLOYMENT_TYPES.includes(et)) setEmploymentType(et);
    const q = params.get("q") ?? params.get("search") ?? "";
    if (q) {
      setSearchInput(q);
      setSearch(q);
    }
  }, []);

  const query = useMemo(
    () => ({
      skip: page * pageSize,
      limit: pageSize,
      search: search || undefined,
      source: source || undefined,
      employment_type: employmentType || undefined,
      sort_by: sortBy,
      order,
    }),
    [page, pageSize, search, source, employmentType, sortBy, order]
  );

  const requestId = useRef(0);

  const load = useCallback(async () => {
    // Deep-link initialisation fires a second query; without this guard the
    // slower unfiltered response could land last and overwrite the filtered one.
    const current = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api.jobs.list(query);
      if (current !== requestId.current) return;
      setJobs(result.items);
      setTotal(result.total);
    } catch (err) {
      if (current !== requestId.current) return;
      setJobs([]);
      setTotal(0);
      setError(err instanceof ApiError ? err.message : "Failed to load jobs");
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  const handleScrape = useCallback(async () => {
    setScraping(true);
    setScrapeResult(null);
    try {
      const result = await api.jobs.refresh({
        keywords: search || "software developer",
        limit: 25,
      });
      setScrapeResult(result);
      setPage(0);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Scrape failed");
    } finally {
      setScraping(false);
    }
  }, [search, load]);

  const handleSort = (field: string) => {
    if (field === sortBy) {
      setOrder(order === "asc" ? "desc" : "asc");
    } else {
      setSortBy(field);
      setOrder(
        field === "title" || field === "company" || field === "location" ? "asc" : "desc"
      );
    }
    setPage(0);
  };

  const resetFilters = () => {
    setSearchInput("");
    setSearch("");
    setSource("");
    setEmploymentType("");
    setPage(0);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Boolean(search || source || employmentType);
  const rangeStart = total === 0 ? 0 : page * pageSize + 1;
  const rangeEnd = Math.min((page + 1) * pageSize, total);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 ml-64 p-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <h1 className="text-3xl font-bold">Entry-Level IT Jobs</h1>
              <p className="text-muted-foreground">
                {loading ? "Loading…" : `${total} jobs`}
                {hasFilters && <span className="ml-2 text-xs">(filters applied)</span>}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                onClick={handleScrape}
                disabled={scraping}
                className="h-10"
                title="Fetch live postings from SEEK / LinkedIn / SJS"
              >
                {scraping ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Scraping…
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Fetch latest jobs
                  </>
                )}
              </Button>

              <div className="relative w-64">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search title, company or location…"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  className="pl-10"
                />
              </div>

              <select
                value={source}
                onChange={(event) => {
                  setSource(event.target.value);
                  setPage(0);
                }}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">All sources</option>
                {SOURCES.map((item) => (
                  <option key={item} value={item}>
                    {SOURCE_LABELS[item] ?? item}
                  </option>
                ))}
              </select>

              <select
                value={employmentType}
                onChange={(event) => {
                  setEmploymentType(event.target.value);
                  setPage(0);
                }}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">All types</option>
                {EMPLOYMENT_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {item.replaceAll("_", " ")}
                  </option>
                ))}
              </select>

              {hasFilters && (
                <Button
                  onClick={resetFilters}
                  className="h-10 bg-transparent text-foreground border border-border hover:bg-accent"
                >
                  <Filter className="w-4 h-4 mr-2" />
                  Clear filters
                </Button>
              )}
            </div>
          </div>

          {error && (
            <div className="mb-4 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={load} className="underline underline-offset-2">
                Retry
              </button>
            </div>
          )}

          {scrapeResult && (
            <div className="mb-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium">
                  Scrape result · {scrapeResult.total} jobs in database
                </span>
                <button
                  onClick={() => setScrapeResult(null)}
                  className="text-xs text-muted-foreground hover:underline"
                >
                  Dismiss
                </button>
              </div>
              <ul className="space-y-1">
                {Object.entries(scrapeResult.results).map(([name, item]) => (
                  <li key={name} className="flex items-start gap-2">
                    {item.ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                    )}
                    <span className="w-20 shrink-0 font-medium">{SOURCE_LABELS[name] ?? name}</span>
                    <span className={item.ok ? "text-muted-foreground" : "text-red-600"}>
                      {item.ok
                        ? `fetched ${item.fetched}, new ${item.inserted}, existing ${item.skipped}${
                            item.filtered ? `, filtered senior/mid ${item.filtered}` : ""
                          }`
                        : item.error}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!loading && jobs.length === 0 && !error && (
            <div className="mb-4 rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
              No jobs in the database yet. Use "Fetch latest jobs" above to pull from SEEK / LinkedIn / SJS.
            </div>
          )}

          {loading ? (
            <div className="rounded-lg border py-16 text-center text-sm text-muted-foreground">
              Loading jobs…
            </div>
          ) : (
            <JobTable jobs={jobs} sortBy={sortBy} order={order} onSort={handleSort} />
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <div>{total > 0 ? `${rangeStart}-${rangeEnd} / ${total}` : "0 / 0"}</div>
            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(0);
                }}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size} per page
                  </option>
                ))}
              </select>
              <Button
                className="h-9 bg-transparent text-foreground border border-border hover:bg-accent px-3"
                onClick={() => setPage((value) => Math.max(0, value - 1))}
                disabled={page === 0 || loading}
              >
                Previous
              </Button>
              <span className="px-1">
                {page + 1} / {totalPages}
              </span>
              <Button
                className="h-9 bg-transparent text-foreground border border-border hover:bg-accent px-3"
                onClick={() => setPage((value) => Math.min(totalPages - 1, value + 1))}
                disabled={page >= totalPages - 1 || loading}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
