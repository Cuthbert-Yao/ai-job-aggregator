"use client";

import React from "react";

export interface Slice {
  key: string;
  label: string;
  count: number;
  color: string;
}

interface DonutProps {
  data: Slice[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string | number;
}

/** Donut built from stroked circles - no chart library, exact control of colors. */
export function DonutChart({
  data,
  size = 190,
  thickness = 22,
  centerLabel,
  centerValue,
}: DonutProps) {
  const slices = data.filter((item) => item.count > 0);
  const total = slices.reduce((sum, item) => sum + item.count, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const arcs = slices.map((item) => {
    const length = total ? (item.count / total) * circumference : 0;
    const arc = { ...item, length, offset };
    offset += length;
    return arc;
  });

  return (
    <div className="flex items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth={thickness}
          />
          {arcs.map((arc) => (
            <circle
              key={arc.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={arc.color}
              strokeWidth={thickness}
              strokeLinecap="butt"
              strokeDasharray={`${arc.length} ${circumference - arc.length}`}
              strokeDashoffset={-arc.offset}
            >
              <title>{`${arc.label}: ${arc.count}`}</title>
            </circle>
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums">
            {centerValue ?? total}
          </span>
          {centerLabel && (
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
              {centerLabel}
            </span>
          )}
        </div>
      </div>

      <ul className="flex-1 space-y-2">
        {data.map((item) => {
          const share = total ? Math.round((item.count / total) * 100) : 0;
          return (
            <li key={item.key} className="flex items-center gap-2 text-sm">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: item.color }}
              />
              <span className="flex-1 truncate text-muted-foreground">{item.label}</span>
              <span className="tabular-nums font-medium">{item.count}</span>
              <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
                {share}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
