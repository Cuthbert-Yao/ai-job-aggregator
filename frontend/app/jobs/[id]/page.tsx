"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, ExternalLink } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { AIMatchPanel } from "@/components/AIMatchPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api";
import { formatDate, getSourceBadgeColor, labelize, sourceLabel } from "@/lib/utils";
import type { Job } from "@/types";

export default function JobDetailPage() {
  const params = useParams<{ id: string }>();
  const jobId = Number(params?.id);

  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!Number.isFinite(jobId)) {
      setError("Invalid job id");
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await api.jobs.get(jobId);
        if (!cancelled) setJob(result);
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof ApiError
              ? err.code === "job_not_found"
                ? "This job does not exist or was removed"
                : err.message
              : "Failed to load the job";
          setError(message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 ml-64 p-8">
        <div className="max-w-5xl mx-auto">
          <Link
            href="/jobs"
            className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to jobs
          </Link>

          {loading ? (
            <div className="rounded-lg border py-20 text-center text-sm text-muted-foreground">
              Loading job details…
            </div>
          ) : error || !job ? (
            <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-6 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1">{error || "Job not found"}</span>
              <Link href="/jobs" className="underline underline-offset-2">
                Back to list
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
                <div>
                  <h1 className="text-3xl font-bold">{job.title}</h1>
                  <p className="text-xl text-muted-foreground mt-1">{job.company}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    <Badge className={getSourceBadgeColor(job.source)}>{job.source}</Badge>
                    <Badge>{job.location}</Badge>
                    {job.salary && <Badge>{job.salary}</Badge>}
                    <Badge>{labelize(job.remote_type)}</Badge>
                    <Badge>{labelize(job.employment_type)}</Badge>
                  </div>
                </div>
                <a href={job.apply_link} target="_blank" rel="noopener noreferrer">
                  <Button className="h-11 px-5 text-base">
                    Apply now
                    <ExternalLink className="w-4 h-4 ml-2" />
                  </Button>
                </a>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Job description</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <p className="whitespace-pre-line text-sm leading-relaxed">
                        {job.description || "No description was provided for this job."}
                      </p>
                      {job.skills.length > 0 && (
                        <div>
                          <h3 className="font-semibold mb-2 text-sm">Required skills</h3>
                          <div className="flex flex-wrap gap-2">
                            {job.skills.map((skill) => (
                              <Badge key={skill}>{skill}</Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <AIMatchPanel jobId={job.id} />
                </div>

                <div className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Job details</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Source</span>
                        <span className="font-medium">{sourceLabel(job.source)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Employment type</span>
                        <span className="font-medium capitalize">
                          {labelize(job.employment_type)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Work mode</span>
                        <span className="font-medium capitalize">
                          {labelize(job.remote_type)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Posted</span>
                        <span className="font-medium">{formatDate(job.post_time)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Added</span>
                        <span className="font-medium">{formatDate(job.created_at)}</span>
                      </div>
                      <a
                        href={job.apply_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block pt-2"
                      >
                        <Button className="w-full">Open original listing</Button>
                      </a>
                    </CardContent>
                  </Card>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
