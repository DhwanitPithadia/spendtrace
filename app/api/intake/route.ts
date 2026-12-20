import { NextRequest, NextResponse } from 'next/server';
import { intakeResponseSchema } from '@/lib/schema';

const MAX_INPUT_LENGTH = 1000;
const RATE_LIMIT_PER_HOUR = 10;
const DAILY_SPEND_CAP_USD = 5.0;
const ESTIMATED_COST_PER_CALL_USD = 0.002; // conservative estimate for a small model call

// Simple in-memory guards (replace with Redis/Supabase table for multi-region scale)
const ipHits = new Map<string, number[]>();
let dailySpend = { date: new Date().toISOString().slice(0, 10), usd: 0 };

function getClientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const oneHourAgo = now - 60 * 60 * 1000;
  const recent = (ipHits.get(ip) ?? []).filter((t) => t > oneHourAgo);
  if (recent.length >= RATE_LIMIT_PER_HOUR) return false;
  recent.push(now);
  ipHits.set(ip, recent);
  return true;
}

function checkAndRecordDailyCap(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (dailySpend.date !== today) {
    dailySpend = { date: today, usd: 0 };
  }
  if (dailySpend.usd + ESTIMATED_COST_PER_CALL_USD > DAILY_SPEND_CAP_USD) {
    return false;
  }
  dailySpend.usd += ESTIMATED_COST_PER_CALL_USD;
  return true;
}

const SYSTEM_PROMPT = `You convert plain-English descriptions of LLM API workloads into strict JSON matching this schema:
{
  "lines": [
    {
      "id": "line-1",
      "label": "Short name",
      "provider": "openai" | "anthropic" | "google" | "mistral" | "deepseek" | "groq_llama",
      "modelId": "gpt-4o" | "gpt-4.1" | "gpt-4o-mini" | "claude-3-7-sonnet" | "claude-3-5-sonnet" | "claude-3-5-haiku" | "gemini-2.5-pro" | "gemini-2.5-flash" | "gemini-2.0-flash-lite" | "mistral-large-latest" | "mistral-medium-latest" | "mistral-small-latest" | "deepseek-r1" | "deepseek-chat" | "deepseek-chat-lite" | "llama-3.3-70b-versatile" | "llama-4-scout-17b" | "llama-3.1-8b-instant",
      "requestsPerMonth": integer > 0,
      "avgInputTokens": integer > 0,
      "avgOutputTokens": integer > 0,
      "taskType": "chat" | "classification" | "summarisation" | "code_generation" | "rag_qa" | "agentic",
      "qualityRequirement": "must_stay_frontier" | "good_enough" | "cheapest_that_works",
      "repeatedPrefixPct": number 0-100,
      "batchablePct": number 0-100,
      "inferredFields": ["list of any field names you estimated"]
    }
  ]
}
Return ONLY valid JSON. Do not include markdown fences or explanations.`;

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please use the manual form below.', fallbackToManual: true },
        { status: 429 }
      );
    }

    const body = await req.json();
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';

    if (!prompt) {
      return NextResponse.json({ error: 'Please describe your workload first.' }, { status: 400 });
    }
    if (prompt.length > MAX_INPUT_LENGTH) {
      return NextResponse.json(
        { error: `Description must be ${MAX_INPUT_LENGTH} characters or fewer.` },
        { status: 400 }
      );
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error: 'AI intake is disabled (no API key configured). Please fill in the manual form below.',
          fallbackToManual: true,
        },
        { status: 503 }
      );
    }

    if (!checkAndRecordDailyCap()) {
      return NextResponse.json(
        {
          error: 'Daily AI intake limit reached ($5/day cap). Please use the manual form below.',
          fallbackToManual: true,
        },
        { status: 429 }
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    const llmRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!llmRes.ok) {
      return NextResponse.json(
        { error: 'AI intake failed. Please use the manual form below.', fallbackToManual: true },
        { status: 502 }
      );
    }

    const data = await llmRes.json();
    const rawContent = data?.choices?.[0]?.message?.content;
    const parsedJson = JSON.parse(rawContent);
    const validated = intakeResponseSchema.safeParse(parsedJson);

    if (!validated.success) {
      return NextResponse.json(
        {
          error: 'AI returned an unexpected format. Please use the manual form below.',
          fallbackToManual: true,
        },
        { status: 422 }
      );
    }

    return NextResponse.json(validated.data);
  } catch {
    return NextResponse.json(
      {
        error: 'AI intake timed out or failed. Please use the manual form below.',
        fallbackToManual: true,
      },
      { status: 500 }
    );
  }
}