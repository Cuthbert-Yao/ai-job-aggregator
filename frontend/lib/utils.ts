import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getMatchScoreColor(score: number): string {
  if (score >= 80) return "bg-emerald-500";
  if (score >= 60) return "bg-blue-500";
  if (score >= 40) return "bg-amber-500";
  return "bg-red-500";
}

export function getMatchScoreText(score: number): string {
  if (score >= 80) return "Strong match";
  if (score >= 60) return "Worth applying";
  if (score >= 40) return "Needs work";
  return "Weak match";
}

export function getSourceBadgeColor(source: string): string {
  switch ((source || "").toLowerCase()) {
    case "seek":
      return "bg-blue-600 text-white";
    case "linkedin":
      return "bg-sky-700 text-white";
    case "sjs":
      return "bg-emerald-600 text-white";
    case "indeed":
      return "bg-indigo-600 text-white";
    case "trademe":
      return "bg-amber-600 text-white";
    default:
      return "bg-slate-500 text-white";
  }
}

const SOURCE_LABELS: Record<string, string> = {
  seek: "SEEK",
  linkedin: "LinkedIn",
  sjs: "SJS",
  indeed: "Indeed",
  trademe: "Trade Me",
};

export function sourceLabel(source: string): string {
  const key = (source || "").toLowerCase();
  return SOURCE_LABELS[key] ?? (source || "-");
}

export function formatDate(value?: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("en-NZ", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    // Pin the zone: scraped timestamps have no offset, so rendering them in the
    // server's zone (often UTC) and the browser's zone (NZ) can differ by a day
    // and break hydration.
    timeZone: "Pacific/Auckland",
  });
}

export function relativeTime(value?: string | null): string {
  if (!value) return "unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown";
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return `${Math.floor(days / 365)} years ago`;
}

export function labelize(value?: string | null): string {
  if (!value) return "n/a";
  return value.replaceAll("_", " ");
}
