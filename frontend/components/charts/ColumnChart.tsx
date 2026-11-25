"use client";

import React from "react";

export interface ColumnDatum {
  date: string;
  count: number;
}

interface ColumnChartProps {
  data: ColumnDatum[];
  height?: number;
  color?: string;
}

function shortDate(iso: string): string {
  const [, month, day] = iso.split("-");
  return `${Number(month)}/${Number(day)}`;
}

/** 14-day posting volume. CSS columns keep it responsive without a chart lib. */
export function ColumnChart({ data, height = 170, color = "#2563eb" }: ColumnChartProps) {
  const peak = Math.max(...data.map((item) => item.count), 1);
  const ticks = [0, 1, 2, 3].map((step) => Math.round((peak / 3) * step)).filter((v, i, arr) => arr.indexOf(v) === i);

  return (
    <div>
      <div className="relative" style={{ height }}>
        {[0, 1, 2, 3].map((step) => (
          <div
            key={step}
            className="absolute left-0 right-0 border-t border-white/5"
            style={{ top: `${(step / 3) * 100}%` }}
          />
        ))}
        <div className="relative flex h-full items-end gap-1.5">
          {data.map((item) => {
            const ratio = item.count / peak;
            const barHeight = item.count === 0 ? 2 : Math.max(6, ratio * 100);
            return (
              <div key={item.date} className="group relative flex h-full flex-1 items-end">
                <div
                  className="w-full rounded-t-[3px] transition-all duration-500 group-hover:opacity-80"
                  style={{
                    height: `${barHeight}%`,
                    backgroundColor: item.count === 0 ? "rgba(148,163,184,0.22)" : color,
                  }}
                  title={`${item.date}: ${item.count}`}
                />
                <div className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[11px] text-slate-100 shadow ring-1 ring-white/10 group-hover:block">
                  {shortDate(item.date)} · {item.count}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-2 flex gap-1.5">
        {data.map((item, index) => (
          <div key={item.date} className="flex-1 text-center text-[10px] text-muted-foreground">
            {index % 2 === 0 ? shortDate(item.date) : ""}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        <span>Peak {peak} per day</span>
        <span>Scale {ticks.join(" · ")}</span>
      </div>
    </div>
  );
}
