"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api";
import type { AIStatus, ModelCatalog, ProviderPreset } from "@/types";

const FALLBACK_PRESETS: ProviderPreset[] = [
  {
    id: "opencode-zen",
    label: "OpenCode Zen (free)",
    base_url: "https://opencode.ai/zen/v1",
    model: "deepseek-v4.1-flash-free",
    free: true,
    note: "Free model ids end with -free and need a key from opencode.ai/auth.",
    docs: "https://opencode.ai/docs/zen/",
  },
  { id: "openai", label: "OpenAI", base_url: "https://api.openai.com/v1", model: "gpt-4o-mini", free: false },
  { id: "deepseek", label: "DeepSeek", base_url: "https://api.deepseek.com/v1", model: "deepseek-chat", free: false },
  { id: "moonshot", label: "Moonshot", base_url: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k", free: false },
];

function formatContext(value?: number | null): string | null {
  if (!value) return null;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
  return `${Math.round(value / 1000)}k`;
}

export default function SettingsPage() {
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [presets, setPresets] = useState<ProviderPreset[]>(FALLBACK_PRESETS);
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const lastFetchedUrl = useRef<string>("");
  const pickerRef = useRef<HTMLDivElement>(null);

  const applyStatus = (next: AIStatus) => {
    setStatus(next);
    setBaseUrl(next.base_url);
    setModel(next.model);
  };

  const loadModels = useCallback(async (url: string, refresh = false) => {
    const target = url.trim();
    if (!target) return;
    setModelsLoading(true);
    try {
      const result = await api.ai.models(target, refresh);
      setCatalog(result);
      lastFetchedUrl.current = target;
    } catch (err) {
      setCatalog({
        base_url: target,
        models: [],
        source: "fallback",
        error: err instanceof ApiError ? err.message : "Unable to load the model list",
      });
    } finally {
      setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [current, presetList] = await Promise.all([
          api.ai.status(),
          api.ai.providers().catch(() => FALLBACK_PRESETS),
        ]);
        if (cancelled) return;
        if (presetList.length > 0) setPresets(presetList);
        applyStatus(current);

        // Fresh install (nothing saved yet): point the form at the free Zen
        // routes instead of an OpenAI account the user may not have.
        const untouched =
          !current.configured &&
          current.base_url.replace(/\/$/, "") === "https://api.openai.com/v1" &&
          current.model === "gpt-4o-mini";
        const zen = presetList.find((preset) => preset.id === "opencode-zen");
        if (untouched && zen) {
          setBaseUrl(zen.base_url);
          setModel(zen.model);
          void loadModels(zen.base_url);
        } else {
          void loadModels(current.base_url);
        }
      } catch (err) {
        if (!cancelled) {
          setMessage({
            type: "error",
            text: err instanceof ApiError ? err.message : "Unable to load the AI configuration",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadModels]);

  // Reload the catalogue when the base URL settles on a new value.
  useEffect(() => {
    if (loading || !baseUrl) return;
    const target = baseUrl.trim();
    if (target === lastFetchedUrl.current) return;
    const timer = setTimeout(() => void loadModels(target), 700);
    return () => clearTimeout(timer);
  }, [baseUrl, loading, loadModels]);

  const activePreset = useMemo(
    () => presets.find((preset) => preset.base_url.replace(/\/$/, "") === baseUrl.trim().replace(/\/$/, "")),
    [presets, baseUrl]
  );

  const options = catalog?.models ?? [];
  const freeCount = options.filter((item) => item.free).length;

  const filteredOptions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((item) =>
      `${item.id} ${item.name || ""}`.toLowerCase().includes(needle)
    );
  }, [options, query]);

  // Close the model picker on outside click or Escape.
  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pickerOpen]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setMessage(null);
    try {
      const payload: { api_key?: string; base_url?: string; model?: string } = {
        base_url: baseUrl.trim(),
        model: model.trim(),
      };
      if (apiKey.trim()) payload.api_key = apiKey.trim();
      const next = await api.ai.saveConfig(payload);
      applyStatus(next);
      setApiKey("");
      setMessage({ type: "ok", text: `Configuration saved, active model ${next.model}` });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Save failed",
      });
    } finally {
      setSaving(false);
    }
  }, [apiKey, baseUrl, model]);

  const handleTest = useCallback(async () => {
    setTesting(true);
    setMessage(null);
    try {
      const result = await api.ai.test();
      setMessage({ type: "ok", text: `Connection OK, ${result.model} responded` });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Connection test failed",
      });
    } finally {
      setTesting(false);
    }
  }, []);

  const handleClear = useCallback(async () => {
    setSaving(true);
    setMessage(null);
    try {
      const next = await api.ai.clearConfig();
      applyStatus(next);
      setApiKey("");
      setMessage({ type: "ok", text: "API key deleted, AI matching is now disabled" });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Delete failed",
      });
    } finally {
      setSaving(false);
    }
  }, []);

  const configured = status?.configured ?? false;

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 ml-64 p-8">
        <div className="max-w-3xl mx-auto">
          <div className="mb-8">
            <h1 className="text-3xl font-bold mb-2">Settings</h1>
            <p className="text-muted-foreground">
              AI matching needs an API key for an OpenAI-compatible endpoint. The key is stored in the backend database and only ever returned masked.
            </p>
          </div>

          <Card className="mb-6">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-primary" />
                AI provider
              </CardTitle>
              {loading ? null : configured ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600">
                  <CheckCircle2 className="w-4 h-4" />
                  Configured {status?.key_hint}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600">
                  <AlertCircle className="w-4 h-4" />
                  No API configured
                </span>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-sm font-medium">API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={configured ? "Saved — leave blank to keep it" : "Paste a key (OpenCode Zen / OpenAI / DeepSeek)"}
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Stored only in the local database, never written to code or returned to the browser.
                  {activePreset?.docs && (
                    <a
                      href={activePreset.docs}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-1 inline-flex items-center gap-0.5 text-primary hover:underline"
                    >
                      Get a key
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-sm font-medium">Base URL</label>
                  <input
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder="https://opencode.ai/zen/v1"
                    className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium">Model</label>
                    <button
                      type="button"
                      onClick={() => void loadModels(baseUrl, true)}
                      disabled={modelsLoading}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${modelsLoading ? "animate-spin" : ""}`} />
                      {options.length > 0 ? `${options.length} available` : "Refresh list"}
                    </button>
                  </div>
                  <div ref={pickerRef} className="relative mt-1.5">
                    <div className="flex gap-1.5">
                      <input
                        value={model}
                        onChange={(event) => setModel(event.target.value)}
                        placeholder="deepseek-v4.1-flash-free"
                        autoComplete="off"
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPickerOpen((open) => !open);
                          setQuery("");
                        }}
                        disabled={options.length === 0}
                        aria-label="Browse models"
                        className="inline-flex shrink-0 items-center justify-center rounded-md border border-border px-2 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${pickerOpen ? "rotate-180" : ""}`}
                        />
                      </button>
                    </div>

                    {pickerOpen && (
                      <div className="absolute right-0 z-50 mt-1 w-full min-w-[320px] overflow-hidden rounded-md border border-border bg-background shadow-xl">
                        <div className="border-b border-border p-2">
                          <input
                            autoFocus
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={`Search ${options.length} models…`}
                            className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                          />
                        </div>
                        <ul className="max-h-64 overflow-y-auto py-1">
                          {filteredOptions.length === 0 && (
                            <li className="px-3 py-3 text-xs text-muted-foreground">
                              No model matches “{query}”. You can still type the id manually.
                            </li>
                          )}
                          {filteredOptions.map((item) => {
                            const ctx = formatContext(item.context);
                            const active = item.id === model;
                            return (
                              <li key={item.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModel(item.id);
                                    setPickerOpen(false);
                                  }}
                                  className={`flex w-full items-start justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-accent ${
                                    active ? "bg-accent/60" : ""
                                  }`}
                                >
                                  <span className="min-w-0">
                                    <span className="block truncate font-medium">
                                      {item.name || item.id}
                                    </span>
                                    <span className="block truncate text-xs text-muted-foreground">
                                      {item.id}
                                      {ctx ? ` · ${ctx} ctx` : ""}
                                    </span>
                                  </span>
                                  {item.free && (
                                    <span className="mt-0.5 shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600">
                                      FREE
                                    </span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                        <div className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
                          {filteredOptions.length} of {options.length} models
                          {freeCount ? ` · ${freeCount} free` : ""}
                        </div>
                      </div>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {modelsLoading
                      ? "Loading model list…"
                      : catalog?.source === "live"
                        ? `${options.length} models from the provider${freeCount ? `, ${freeCount} free` : ""}`
                        : "Using the built-in list (this endpoint exposes no model catalogue)"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {presets.map((preset) => {
                  const active = activePreset?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setBaseUrl(preset.base_url);
                        setModel(preset.model);
                      }}
                      className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:bg-accent"
                      }`}
                    >
                      {preset.label}
                      {preset.free && (
                        <span className={active ? "ml-1 opacity-80" : "ml-1 text-emerald-600"}>FREE</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {activePreset?.note && (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                  {activePreset.note}
                </div>
              )}

              {message && (
                <div
                  className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                    message.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-red-200 bg-red-50 text-red-700"
                  }`}
                >
                  {message.type === "ok" ? (
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  )}
                  <span>{message.text}</span>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button onClick={handleSave} disabled={saving || loading} className="h-10">
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    "Save configuration"
                  )}
                </Button>
                <Button
                  onClick={handleTest}
                  disabled={testing || !configured}
                  className="h-10 bg-transparent text-foreground border border-border hover:bg-accent"
                >
                  {testing ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Testing…
                    </>
                  ) : (
                    "Test connection"
                  )}
                </Button>
                <Button
                  onClick={handleClear}
                  disabled={saving || !configured}
                  className="h-10 bg-transparent text-red-600 border border-red-200 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete key
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">How it works</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>1. Paste your resume on a job detail page and click “Run match”.</p>
              <p>2. The backend sends the job description and your resume to the model you configured and demands strict JSON.</p>
              <p>3. Results are stored in the ai_analyses table, so reopening the page reads the previous run.</p>
              <p>4. Without a key the detail page shows “No API configured” instead of inventing a score.</p>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
