"use client";

import React from "react";

export interface BarDatum {
  key: string;
  label: string;
  count: number;
  color?: string;
}

interface HBarProps {
  data: BarDatum[];
  max?: number;
  showShare?: boolean;
  total?: number;
  barClassName?: string;
}

/** Horizontal bars: the workhorse view for regions and companies. */
export function HBarChart({ data, max, showShare, total, barClassName }: HBarProps) {
  const peak = max ?? Math.max(...data.map((item) => item.count), 1);
  const sum = total ?? data.reduce((acc, item) => acc + item.count, 0);

  return (
    <div className="space-y-3">
      {data.map((item) => {
        const width = Math.max(2, Math.round((item.count / peak) * 100));
        const share = sum ? Math.round((item.count / sum) * 100) : 0;
        return (
          <div key={item.key} className="group">
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="truncate pr-2 text-muted-foreground">{item.label}</span>
              <span className="shrink-0 tabular-nums font-medium">
                {item.count}
                {showShare && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">{share}%</span>
                )}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/5">
              <div
                className={`h-full rounded-full transition-all duration-500 ${barClassName ?? ""}`}
                style={{
                  width: `${width}%`,
                  backgroundColor: item.color ?? "hsl(var(--primary))",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
