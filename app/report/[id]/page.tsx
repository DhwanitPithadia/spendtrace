import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { Metadata } from 'next';
import { OptimizationReport } from '@/lib/types';
import { Suspense } from 'react';

async function fetchPublicReport(id: string): Promise<OptimizationReport | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  const supabase = createClient(url, key);
  const { data } = await supabase
    .from('reports')
    .select('report_json') // Strictly excludes email & company
    .eq('id', id)
    .single();
  return (data?.report_json as OptimizationReport) ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const report = await fetchPublicReport(id);
  const savings = report
  ? `₹${Math.round(report.annualSavings * USD_TO_INR).toLocaleString('en-IN')}/yr`
  : 'LLM Savings';

  return {
    title: `SpendTrace Report: ${savings} potential savings`,
    description: 'See the exact model downgrade, caching, batch, and routing savings breakdown.',
    openGraph: {
      title: `SpendTrace: ${savings} in potential LLM savings`,
      description: 'Public anonymized cost optimization report powered by Meterline.',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: `SpendTrace: ${savings} in potential LLM savings`,
      description: 'Public anonymized cost optimization report powered by Meterline.',
    },
  };
}

const USD_TO_INR = 95; // update this rate whenever needed

const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: n * USD_TO_INR < 10 ? 2 : 0,
  }).format(n * USD_TO_INR);
  
async function ReportContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await fetchPublicReport(id);

  if (!report) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 text-center text-slate-100">
        <h1 className="text-2xl font-bold">Report not found</h1>
        <p className="mt-2 text-sm text-slate-400">
          This report may not exist or your database isn&apos;t connected yet.
        </p>
        <Link
          href="/"
          className="mt-6 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
        >
          Run your own optimization
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Public Anonymized Report #{id}
            </p>
            <h1 className="mt-1 text-3xl font-bold">SpendTrace Cost Breakdown</h1>
          </div>
          <Link
            href="/"
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
          >
            Optimize Yours
          </Link>
        </div>

        <div className="mb-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-xs uppercase text-slate-400">Current Monthly</p>
            <p className="mt-2 text-3xl font-bold">{fmt(report.currentMonthlySpend)}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-xs uppercase text-slate-400">Optimised Monthly</p>
            <p className="mt-2 text-3xl font-bold text-emerald-400">{fmt(report.optimizedMonthlySpend)}</p>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-6">
            <p className="text-xs uppercase text-emerald-300">Annual Savings</p>
            <p className="mt-2 text-3xl font-bold text-emerald-300">{fmt(report.annualSavings)}</p>
          </div>
        </div>

        <div className="space-y-4">
          {report.lines.map((line) => (
            <div key={line.lineId} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{line.label}</h2>
                <span className="text-sm font-semibold text-emerald-400">
                  Save {fmt(line.totalMonthlySavings)}/mo
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-300">
                {line.currentModel.name} ({fmt(line.currentMonthlyCost)}/mo) →{' '}
                {line.recommendedModel.name} ({fmt(line.optimizedMonthlyCost)}/mo). {line.reason}
              </p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

export default function PublicReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<div className="p-8 text-center">Loading report...</div>}>
      <ReportContent params={params} />
    </Suspense>
  );
}