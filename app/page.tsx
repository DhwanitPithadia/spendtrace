'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  Sparkles,
  Plus,
  Trash2,
  AlertCircle,
  TrendingDown,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { MODELS } from '@/lib/pricing';
import { runOptimization } from '@/lib/cost-engine';
import {
  ProviderId,
  QualityRequirement,
  TaskType,
  WorkloadLine,
} from '@/lib/types';

const STORAGE_KEY = 'spendtrace_workloads_v1';

const DEFAULT_LINE: WorkloadLine = {
  id: 'line-1',
  label: 'Support Chatbot',
  provider: 'openai',
  modelId: 'gpt-4o',
  requestsPerMonth: 40_000,
  avgInputTokens: 1_500,
  avgOutputTokens: 300,
  taskType: 'chat',
  qualityRequirement: 'good_enough',
  repeatedPrefixPct: 40,
  batchablePct: 0,
};

const PROVIDERS: { id: ProviderId; label: string }[] = [
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'google', label: 'Google (Gemini)' },
  { id: 'mistral', label: 'Mistral' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'groq_llama', label: 'Llama (Groq)' },
];

const TASK_TYPES: { id: TaskType; label: string }[] = [
  { id: 'chat', label: 'Chat / Assistant' },
  { id: 'classification', label: 'Classification / Extraction' },
  { id: 'summarisation', label: 'Summarisation' },
  { id: 'code_generation', label: 'Code Generation' },
  { id: 'rag_qa', label: 'RAG / Q&A' },
  { id: 'agentic', label: 'Agentic / Multi-step' },
];

const QUALITY_OPTIONS: { id: QualityRequirement; label: string }[] = [
  { id: 'must_stay_frontier', label: 'Must stay frontier' },
  { id: 'good_enough', label: 'Good enough is fine' },
  { id: 'cheapest_that_works', label: 'Cheapest that works' },
];

const USD_TO_INR = 84; // update this rate whenever needed

const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: n * USD_TO_INR < 10 ? 2 : 0,
  }).format(n * USD_TO_INR);

export default function HomePage() {
  const [lines, setLines] = useState<WorkloadLine[]>([DEFAULT_LINE]);
  const [hydrated, setHydrated] = useState(false);

  // AI Intake state
  const [plainInput, setPlainInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuccess, setAiSuccess] = useState(false);

  // Lead capture & shareable link state
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Load persisted form state
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) setLines(parsed);
      }
    } catch {
      // ignore corrupted storage
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist form state on every change
  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  }, [lines, hydrated]);

  const report = useMemo(() => runOptimization(lines), [lines]);

  const chartData = [
    { name: 'Downgrade', value: Number(report.totalLevers.downgradeSavings.toFixed(2)), color: '#2563eb' },
    { name: 'Caching', value: Number(report.totalLevers.cachingSavings.toFixed(2)), color: '#0ea5e9' },
    { name: 'Batch', value: Number(report.totalLevers.batchSavings.toFixed(2)), color: '#14b8a6' },
    { name: 'Routing', value: Number(report.totalLevers.routingSavings.toFixed(2)), color: '#8b5cf6' },
    { name: 'Committed (20%)', value: Number(report.totalLevers.committedCapacitySavings.toFixed(2)), color: '#10b981' },
  ];

  async function handleAiIntake(e: React.FormEvent) {
    e.preventDefault();
    if (!plainInput.trim()) return;
    setAiLoading(true);
    setAiError(null);
    setAiSuccess(false);

    try {
      const res = await fetch('/api/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: plainInput }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.lines)) {
        setAiError(data.error || 'Could not parse workload. Please use the manual form below.');
        return;
      }
      setLines(data.lines);
      setAiSuccess(true);
    } catch {
      setAiError('Network error calling AI intake. Please fill in the manual form below.');
    } finally {
      setAiLoading(false);
    }
  }

  function updateLine(id: string, patch: Partial<WorkloadLine>) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== id) return line;
        const next = { ...line, ...patch };
        if (patch.provider && patch.provider !== line.provider) {
          const firstModel = MODELS.find((m) => m.provider === patch.provider);
          if (firstModel) next.modelId = firstModel.id;
        }
        if (next.inferredFields) {
          const editedKeys = Object.keys(patch);
          next.inferredFields = next.inferredFields.filter((f) => !editedKeys.includes(f));
        }
        return next;
      })
    );
  }

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        ...DEFAULT_LINE,
        id: `line-${Date.now()}`,
        label: `Workload ${prev.length + 1}`,
        taskType: 'classification',
        requestsPerMonth: 100_000,
        avgInputTokens: 600,
        avgOutputTokens: 100,
        batchablePct: 50,
      },
    ]);
  }

  function removeLine(id: string) {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((l) => l.id !== id));
  }

  async function handleSaveReport(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setSavedMsg('Saving report...');
    setSavedUrl(null);
    setCopied(false);

    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, company, lines }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSavedMsg(data.error || 'Could not save report.');
        return;
      }
      setSavedMsg(null);
      setSavedUrl(data.shareUrl);
    } catch (err) {
      console.error(err);
      setSavedMsg(`Network error: ${err instanceof Error ? err.message : 'Request failed'}`);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="mb-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <TrendingDown className="h-3.5 w-3.5" />
              Powered by Meterline
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">SpendTrace</h1>
            <p className="mt-1 max-w-2xl text-slate-400">
              Find out how much you overpay on LLM APIs across model downgrades, prompt caching, batch pricing, routing, and committed capacity.
            </p>
          </div>
        </header>

        {/* Plain-English AI Intake */}
        <section className="mb-8 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-blue-400">
            <Sparkles className="h-4 w-4" />
            Describe your workload in plain English (optional)
          </div>
          <form onSubmit={handleAiIntake} className="flex flex-col gap-3 sm:flex-row">
            <textarea
              value={plainInput}
              onChange={(e) => setPlainInput(e.target.value)}
              maxLength={1000}
              rows={2}
              placeholder='e.g. "Support bot on GPT-4o with 40k chats/month and a long system prompt, plus a nightly job tagging 200k tickets."'
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={aiLoading || !plainInput.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50 sm:w-44"
            >
              {aiLoading ? 'Parsing...' : 'Auto-fill Form'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
          {aiError && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {aiError}
            </div>
          )}
          {aiSuccess && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Workload extracted. Fields marked <span className="font-semibold">Inferred</span> were estimated—review or edit them below.
            </div>
          )}
        </section>

        {/* Headline KPI Cards */}
        <section className="mb-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Current Monthly Spend
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-100">
              {fmt(report.currentMonthlySpend)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Optimised Monthly Spend
            </p>
            <p className="mt-2 text-3xl font-bold text-emerald-400">
              {fmt(report.optimizedMonthlySpend)}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-6">
            <p className="text-xs font-medium uppercase tracking-wider text-emerald-300">
              Potential Annual Savings
            </p>
            <p className="mt-2 text-3xl font-bold text-emerald-300">
              {fmt(report.annualSavings)}
            </p>
            <p className="mt-1 text-xs text-emerald-200/80">
              {fmt(report.monthlySavings)} / month saved
            </p>
          </div>
        </section>

        {/* Conditional Meterline / Honest Low-Savings Banner */}
        {report.monthlySavings >= 1000 && (
          <div className="mb-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-emerald-300">
                You could save {fmt(report.annualSavings)}/year with Meterline
              </h2>
              <p className="mt-1 text-sm text-emerald-100/80">
                Workloads over {fmt(1000)}/mo in savings qualify for dedicated routing + 20% committed-use API capacity.
              </p>
            </div>
            <a
              href="#save-report"
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Book a Meterline Call
            </a>
          </div>
        )}
        {report.monthlySavings < 50 && (
          <div className="mb-8 rounded-2xl border border-slate-700 bg-slate-900 p-5 text-sm text-slate-300">
            <span className="font-semibold text-white">Your setup is already efficient.</span>{' '}
            Potential savings are under {fmt(50)}/month—we won&apos;t invent savings. Leave your email below if you want an alert when provider prices drop for your stack.
          </div>
        )}

        {/* Workload Input Lines */}
        <section className="mb-10">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold">Your Workloads</h2>
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Add Workload
            </button>
          </div>

          <div className="space-y-4">
            {lines.map((line) => {
              const providerModels = MODELS.filter((m) => m.provider === line.provider);
              const isInferred = (field: string) => line.inferredFields?.includes(field);

              return (
                <div
                  key={line.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5"
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <input
                      type="text"
                      value={line.label}
                      onChange={(e) => updateLine(line.id, { label: e.target.value })}
                      className="w-full max-w-xs rounded-lg border border-transparent bg-transparent px-2 py-1 text-base font-semibold text-white hover:border-slate-700 focus:border-blue-500 focus:bg-slate-950 focus:outline-none"
                    />
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(line.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-red-400"
                        aria-label="Remove workload"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="text-xs text-slate-400">
                      Provider
                      <select
                        value={line.provider}
                        onChange={(e) => updateLine(line.id, { provider: e.target.value as ProviderId })}
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        {PROVIDERS.map((p) => (
                          <option key={p.id} value={p.id}>{p.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs text-slate-400">
                      Model
                      <select
                        value={line.modelId}
                        onChange={(e) => updateLine(line.id, { modelId: e.target.value })}
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        {providerModels.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs text-slate-400">
                      Task Type
                      <select
                        value={line.taskType}
                        onChange={(e) => updateLine(line.id, { taskType: e.target.value as TaskType })}
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        {TASK_TYPES.map((t) => (
                          <option key={t.id} value={t.id}>{t.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs text-slate-400">
                      Quality Requirement
                      <select
                        value={line.qualityRequirement}
                        onChange={(e) =>
                          updateLine(line.id, { qualityRequirement: e.target.value as QualityRequirement })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        {QUALITY_OPTIONS.map((q) => (
                          <option key={q.id} value={q.id}>{q.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs text-slate-400">
                      Requests / Month {isInferred('requestsPerMonth') && <span className="ml-1 rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] text-blue-300">Inferred</span>}
                      <input
                        type="number"
                        min={1}
                        value={line.requestsPerMonth}
                        onChange={(e) =>
                          updateLine(line.id, { requestsPerMonth: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      />
                    </label>

                    <label className="text-xs text-slate-400">
                      Avg Input Tokens {isInferred('avgInputTokens') && <span className="ml-1 rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] text-blue-300">Inferred</span>}
                      <input
                        type="number"
                        min={1}
                        value={line.avgInputTokens}
                        onChange={(e) =>
                          updateLine(line.id, { avgInputTokens: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      />
                    </label>

                    <label className="text-xs text-slate-400">
                      Avg Output Tokens {isInferred('avgOutputTokens') && <span className="ml-1 rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] text-blue-300">Inferred</span>}
                      <input
                        type="number"
                        min={1}
                        value={line.avgOutputTokens}
                        onChange={(e) =>
                          updateLine(line.id, { avgOutputTokens: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-slate-400">
                        Prefix %
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={line.repeatedPrefixPct}
                          onChange={(e) =>
                            updateLine(line.id, {
                              repeatedPrefixPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-white"
                        />
                      </label>
                      <label className="text-xs text-slate-400">
                        Batchable %
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={line.batchablePct}
                          onChange={(e) =>
                            updateLine(line.id, {
                              batchablePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-white"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Savings Breakdown Chart */}
        <section className="mb-10 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="mb-1 text-xl font-bold">Monthly Savings by Lever</h2>
          <p className="mb-6 text-xs text-slate-400">
            Applied sequentially so levers never double-count: Downgrade → Caching → Batch → Routing (60% easy split) → Meterline Committed Capacity (flat 20%).
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={12}
                  tickFormatter={(v) => `₹${Math.round(v * USD_TO_INR).toLocaleString('en-IN')}`}
                />
                <Tooltip
                  formatter={(v) => fmt(Number(v ?? 0))}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#f8fafc',
                  }}
                  itemStyle={{ color: '#34d399' }}
                  labelStyle={{ color: '#f8fafc' }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Per-Line Recommendations & Top 3 Options */}
        <section className="mb-10 space-y-6">
          <h2 className="text-xl font-bold">Per-Line Breakdown</h2>
          {report.lines.map((item) => (
            <div
              key={item.lineId}
              className="rounded-2xl border border-slate-800 bg-slate-900 p-6"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-white">{item.label}</h3>
                <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                  Save {fmt(item.totalMonthlySavings)}/mo
                </span>
              </div>
              <p className="mb-4 text-sm text-slate-300">
                <span className="font-semibold text-slate-100">{item.currentModel.name}</span> ({fmt(item.currentMonthlyCost)}/mo)
                {' → '}
                <span className="font-semibold text-emerald-400">{item.recommendedModel.name}</span> ({fmt(item.optimizedMonthlyCost)}/mo).{' '}
                {item.reason}
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Option</th>
                      <th className="py-2 pr-4 font-medium">Base Monthly Cost</th>
                      <th className="py-2 pr-4 font-medium">Quality Tier</th>
                      <th className="py-2 font-medium">Trade-off</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {item.topOptions.map((opt) => (
                      <tr key={opt.modelId}>
                        <td className="py-2.5 pr-4 font-medium text-slate-100">{opt.name}</td>
                        <td className="py-2.5 pr-4 text-slate-300">{fmt(opt.monthlyCost)}</td>
                        <td className="py-2.5 pr-4 text-slate-300">Tier {opt.qualityTier}</td>
                        <td className="py-2.5 text-slate-400">{opt.tradeOff}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>

        {/* Save Report / Lead Capture */}
        <section
          id="save-report"
          className="rounded-2xl border border-slate-800 bg-slate-900 p-6"
        >
          <h2 className="text-lg font-bold">
            {report.monthlySavings < 50 ? 'Get price-drop alerts for your stack' : 'Save & share this report'}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            No login required. Enter your email to get a permanent link (email and company are stripped from public shared URLs).
          </p>
          <form onSubmit={handleSaveReport} className="mt-4 grid gap-3 sm:grid-cols-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500"
            />
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Company (optional)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500"
            />
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              Save Report
            </button>
          </form>

          {savedMsg && <p className="mt-3 text-xs text-slate-300">{savedMsg}</p>}

          {savedUrl && (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                readOnly
                value={savedUrl}
                onClick={(e) => e.currentTarget.select()}
                className="flex-1 rounded-xl border border-emerald-500/40 bg-slate-950 px-4 py-2.5 text-sm text-emerald-300 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(savedUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700"
              >
                {copied ? 'Copied!' : 'Copy Link'}
              </button>
              <a
                href={savedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-emerald-500"
              >
                Open Report
              </a>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}