import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { workloadLineSchema } from '@/lib/schema';
import { runOptimization } from '@/lib/cost-engine';
import { OptimizationReport } from '@/lib/types';

// Simple in-memory store for local dev when Supabase env vars aren't set yet
const localReports = new Map<string, OptimizationReport>();

const saveRequestSchema = z.object({
  email: z.string().email(),
  company: z.string().max(120).optional(),
  role: z.string().max(80).optional(),
  spendBand: z.string().max(60).optional(),
  lines: z.array(workloadLineSchema).min(1).max(10),
});

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = saveRequestSchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input. Check your email and workload.' }, { status: 400 });
    }

    // const { email, company, role, spendBand, lines } = parsed.data;
    // const normalizedEmail = email.trim().toLowerCase();

    // 1. Connect to Supabase (no silent fallback)
    const { email, company, role, spendBand, lines } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();

    // 1. Connect to Supabase
    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          error:
            'Supabase env vars missing on server. Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) in .env.local and restart npm run dev.',
        },
        { status: 500 }
      );
    }

    // Case-insensitive lookup so "DJ@outlook.com" matches "dj@outlook.com"
    const { data: existing } = await supabase
      .from('reports')
      .select('id')
      .ilike('email', normalizedEmail)
      .maybeSingle();

    const reportId = existing?.id ?? crypto.randomUUID().slice(0, 8);
    const createdAt = new Date().toISOString();
    const report = { ...runOptimization(lines, createdAt), id: reportId };

    // Upsert by `id` (updates the existing row if found, inserts if new)
    const { error: dbErr } = await supabase.from('reports').upsert(
      {
        id: reportId,
        email: normalizedEmail,
        company: company?.trim() || null,
        role: role || null,
        spend_band: spendBand || null,
        workload_lines: lines,
        report_json: report,
        monthly_savings: report.monthlySavings,
        annual_savings: report.annualSavings,
        created_at: createdAt,
      },
      { onConflict: 'id' }
    );

    if (dbErr) {
      console.error('Supabase insert error:', dbErr);
      return NextResponse.json(
        { error: `Supabase error: ${dbErr.message}` },
        { status: 500 }
      );
    }

    // 2. Build public share URL
    const origin = req.headers.get('origin') || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const shareUrl = `${origin}/report/${reportId}`;

    // 3. Send transactional email via Resend (if configured)
    if (process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const fromEmail = process.env.RESEND_FROM_EMAIL || 'SpendTrace <onboarding@resend.dev>';
      await resend.emails.send({
        from: fromEmail,
        to: normalizedEmail,
        subject: `Your SpendTrace report: $${Math.round(report.annualSavings).toLocaleString()}/yr potential savings`,
        html: `
          <div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
            <h2>Your SpendTrace LLM Cost Report</h2>
            <p>We analyzed your workload and found up to <strong>₹${Math.round(report.annualSavings).toLocaleString()}/year</strong> (₹${Math.round(report.monthlySavings).toLocaleString()}/month) in potential savings.</p>
            <p><a href="${shareUrl}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">View & Share Your Report</a></p>
            <p style="font-size:12px;color:#64748b;">Your email and company name are stripped from the public report link.</p>
          </div>
        `,
      }).catch((err) => console.error('Resend error:', err));
    }

    return NextResponse.json({ id: reportId, shareUrl, report });
  } catch (err) {
    console.error('Save report error:', err);
    return NextResponse.json({ error: 'Failed to save report.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const supabase = getSupabase();
  if (supabase) {
    const { data, error } = await supabase
      .from('reports')
      .select('id, report_json, created_at') // Strips email & company!
      .eq('id', id)
      .single();
    if (error || !data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(data.report_json);
  }

  const local = localReports.get(id);
  if (!local) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(local);
}