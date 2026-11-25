"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, KeyRound, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api";
import { getMatchScoreColor, getMatchScoreText } from "@/lib/utils";
import type { AIMatchResult, AIStatus } from "@/types";

const RESUME_KEY = "job-aggregator:resume-text";

interface Props {
  jobId: number;
}

function ScoreBar({ label, value }: { label: string; value?: number | null }) {
  if (value === null || value === undefined) return null;
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{Math.round(value)}</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full ${getMatchScoreColor(value)}`}
          style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export function AIMatchPanel({ jobId }: Props) {
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [resume, setResume] = useState("");
  const [saved, setSaved] = useState(false);
  const [result, setResult] = useState<AIMatchResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem(RESUME_KEY);
    if (stored) setResume(stored);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const statusResult = await api.ai.status();
        if (cancelled) return;
        setStatus(statusResult);
        if (statusResult.configured) {
          const analyses = await api.ai.analyses(jobId);
          if (!cancelled && analyses.length > 0) setResult(analyses[0]);
        }
      } catch (err) {
        if (!cancelled) {
          setError({
            code: err instanceof ApiError ? err.code : "unknown",
            message: err instanceof ApiError ? err.message : "Unable to read the AI status",
          });
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  const persistResume = (value: string) => {
    setResume(value);
    window.localStorage.setItem(RESUME_KEY, value);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1500);
  };

  const runMatch = useCallback(async () => {
    setRunning(true);
    setError(null);
    try {
      const match = await api.ai.match(jobId, resume, true);
      setResult(match);
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ code: err.code, message: err.message });
        if (err.code === "ai_not_configured") {
          setStatus((prev) => (prev ? { ...prev, configured: false } : prev));
        }
      } else {
        setError({ code: "unknown", message: "AI matching failed, please try again" });
      }
    } finally {
      setRunning(false);
    }
  }, [jobId, resume]);

  const configured = status?.configured ?? false;
  const resumeTooShort = resume.trim().length < 20;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          AI match analysis
        </CardTitle>
        {configured && result && (
          <Button
            onClick={runMatch}
            disabled={running || resumeTooShort}
            className="h-8 px-3 bg-transparent text-foreground border border-border hover:bg-accent"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${running ? "animate-spin" : ""}`} />
            Re-analyse
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {checking ? (
          <p className="text-sm text-muted-foreground">Checking AI configuration…</p>
        ) : !configured ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-amber-800">
              <KeyRound className="w-4 h-4" />
              No API configured
            </div>
            <p className="mt-1 text-sm text-amber-700">
              No AI API key has been saved yet, so match analysis is unavailable.
            </p>
            <Link
              href="/settings"
              className="mt-3 inline-flex items-center rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
            >
              Add an API key in Settings
            </Link>
          </div>
        ) : (
          <>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-medium">Your resume text</label>
                <span className="text-xs text-muted-foreground">
                  {saved ? "Saved locally" : `${resume.trim().length} chars`}
                </span>
              </div>
              <textarea
                value={resume}
                onChange={(event) => persistResume(event.target.value)}
                rows={6}
                placeholder="Paste your resume here (skills, projects, internships). It stays in your browser and is only sent to the model you configured when you run an analysis."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Model: {status?.model} · at least 20 characters
                </span>
                <Button
                  onClick={runMatch}
                  disabled={running || resumeTooShort}
                  className="h-9"
                >
                  {running ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Analysing…
                    </>
                  ) : (
                    <>Run match</>
                  )}
                </Button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error.message}</span>
              </div>
            )}

            {result && (
              <div className="space-y-4 border-t pt-4">
                <div className="flex items-center gap-4">
                  <div className="relative w-20 h-20 shrink-0">
                    <svg viewBox="0 0 36 36" className="w-20 h-20 -rotate-90">
                      <circle cx="18" cy="18" r="15.9" fill="none" stroke="#e5e7eb" strokeWidth="3" />
                      <circle
                        cx="18"
                        cy="18"
                        r="15.9"
                        fill="none"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeDasharray={`${Math.min(100, result.score)} 100`}
                        className="text-primary"
                        stroke="currentColor"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-bold">{Math.round(result.score)}</span>
                      <span className="text-[10px] text-muted-foreground">/100</span>
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">{getMatchScoreText(result.score)}</div>
                    {result.summary && (
                      <p className="text-sm text-muted-foreground mt-1">{result.summary}</p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {result.model && <Badge>{result.model}</Badge>}
                      {result.cached && <Badge>Cached result</Badge>}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <ScoreBar label="Skills" value={result.skill_match} />
                  <ScoreBar label="Experience" value={result.experience_match} />
                  <ScoreBar label="Location" value={result.location_match} />
                  <ScoreBar label="Industry" value={result.industry_match} />
                  <ScoreBar label="Education" value={result.education_match} />
                  {result.interview_probability !== null &&
                    result.interview_probability !== undefined && (
                      <ScoreBar label="Interview odds" value={result.interview_probability} />
                    )}
                </div>

                {result.reasons.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium mb-1.5">Reasons</h4>
                    <ul className="space-y-1 text-sm text-muted-foreground list-disc pl-5">
                      {result.reasons.map((reason, index) => (
                        <li key={index}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.missing_skills.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium mb-1.5">Missing skills</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {result.missing_skills.map((skill) => (
                        <Badge key={skill} className="bg-red-100 text-red-700">
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {(result.why_suitable || result.why_not_suitable) && (
                  <div className="grid gap-2 text-sm">
                    {result.why_suitable && (
                      <p className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-800">
                        Strengths: {result.why_suitable}
                      </p>
                    )}
                    {result.why_not_suitable && (
                      <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
                        Risks: {result.why_not_suitable}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
