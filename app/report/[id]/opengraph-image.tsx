import { ImageResponse } from 'next/og';
import { createClient } from '@supabase/supabase-js';

//export const runtime = 'edge';
//export const instant = false;
export const alt = 'SpendTrace LLM Cost Optimization Report';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

async function getSavings(id: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  const supabase = createClient(url, key);
  const { data } = await supabase
    .from('reports')
    .select('annual_savings, monthly_savings')
    .eq('id', id)
    .single();
  return data;
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getSavings(id);
  const annual = data ? `$${Math.round(Number(data.annual_savings)).toLocaleString()}` : 'Your LLM';
  const monthly = data ? `$${Math.round(Number(data.monthly_savings)).toLocaleString()}/mo` : 'Optimization';

  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#020617',
          color: '#f8fafc',
          padding: '64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              background: 'rgba(16,185,129,0.15)',
              color: '#34d399',
              padding: '8px 18px',
              borderRadius: '999px',
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            SpendTrace · Powered by Meterline
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 34, color: '#94a3b8', marginBottom: 12 }}>
            Potential Annual LLM Savings
          </div>
          <div style={{ fontSize: 96, fontWeight: 800, color: '#34d399', lineHeight: 1.05 }}>
            {annual}
          </div>
          <div style={{ fontSize: 32, color: '#cbd5e1', marginTop: 16 }}>
            {monthly} across downgrade, caching, batch, routing & committed capacity
          </div>
        </div>

        <div style={{ fontSize: 22, color: '#64748b' }}>
          Public anonymized report #{id} · No email or company data shown
        </div>
      </div>
    ),
    { ...size }
  );
}