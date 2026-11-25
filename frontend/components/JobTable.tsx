"use client";

import React from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getSourceBadgeColor, labelize, relativeTime, sourceLabel } from "@/lib/utils";
import type { Job } from "@/types";

interface JobTableProps {
  jobs: Job[];
  sortBy: string;
  order: "asc" | "desc";
  onSort: (field: string) => void;
}

const COLUMNS: Array<{ key: string; label: string; sortable: boolean; className?: string }> = [
  { key: "source", label: "Source", sortable: false },
  { key: "title", label: "Job title", sortable: true },
  { key: "company", label: "Company", sortable: true },
  { key: "location", label: "Location", sortable: true },
  { key: "post_time", label: "Posted", sortable: true },
  { key: "actions", label: "Actions", sortable: false, className: "text-right" },
];

export function JobTable({ jobs, sortBy, order, onSort }: JobTableProps) {
  if (jobs.length === 0) {
    return (
      <div className="rounded-lg border py-16 text-center text-sm text-muted-foreground">
        No jobs match these filters. Try a different keyword or filter.
      </div>
    );
  }

  return (
    <div className="rounded-lg border overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr>
            {COLUMNS.map((column) => {
              const isSorted = sortBy === column.key;
              return (
                <th
                  key={column.key}
                  className={`h-12 whitespace-nowrap px-4 text-left align-middle font-medium text-muted-foreground ${column.className || ""}`}
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => onSort(column.key)}
                      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                    >
                      {column.label}
                      {isSorted &&
                        (order === "asc" ? (
                          <ArrowUp className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5" />
                        ))}
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id} className="border-t transition-colors hover:bg-muted/40">
              <td className="p-4 align-middle">
                <Badge className={getSourceBadgeColor(job.source)}>{sourceLabel(job.source)}</Badge>
              </td>
              <td className="p-4 align-middle">
                <Link href={`/jobs/${job.id}`} className="font-medium hover:text-primary">
                  {job.title}
                </Link>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {labelize(job.employment_type)} · {labelize(job.remote_type)}
                </div>
              </td>
              <td className="p-4 align-middle">{job.company}</td>
              <td className="p-4 align-middle">
                <div>{job.location}</div>
                {job.salary && (
                  <div className="text-xs text-muted-foreground mt-0.5">{job.salary}</div>
                )}
              </td>
              <td className="p-4 align-middle text-muted-foreground">
                {relativeTime(job.post_time || job.created_at)}
              </td>
              <td className="p-4 align-middle">
                <div className="flex justify-end gap-2">
                  <Link href={`/jobs/${job.id}`}>
                    <Button className="h-8 px-3 bg-transparent text-foreground border border-border hover:bg-accent">
                      View
                    </Button>
                  </Link>
                  <a href={job.apply_link} target="_blank" rel="noopener noreferrer">
                    <Button className="h-8 px-3">
                      Apply
                      <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
                    </Button>
                  </a>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
