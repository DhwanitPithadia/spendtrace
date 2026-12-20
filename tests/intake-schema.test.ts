import { describe, expect, it } from 'vitest';
import { intakeResponseSchema } from '../lib/schema';

describe('intake-schema validation', () => {
  it('accepts valid structured LLM output', () => {
    const valid = {
      lines: [
        {
          id: 'line-1',
          label: 'Support Chatbot',
          provider: 'openai',
          modelId: 'gpt-4o',
          requestsPerMonth: 40000,
          avgInputTokens: 1200,
          avgOutputTokens: 300,
          taskType: 'chat',
          qualityRequirement: 'good_enough',
          repeatedPrefixPct: 40,
          batchablePct: 0,
          inferredFields: ['avgInputTokens', 'avgOutputTokens', 'repeatedPrefixPct'],
        },
      ],
    };

    const result = intakeResponseSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it('rejects malformed LLM output with unknown provider or negative tokens', () => {
    const invalid = {
      lines: [
        {
          id: 'line-1',
          label: 'Broken Line',
          provider: 'unknown-provider',
          modelId: 'fake-model',
          requestsPerMonth: -500,
          avgInputTokens: 1000,
          avgOutputTokens: 200,
          taskType: 'chat',
          qualityRequirement: 'good_enough',
          repeatedPrefixPct: 120,
          batchablePct: 0,
        },
      ],
    };

    const result = intakeResponseSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('rejects empty lines array so app falls back to manual form', () => {
    const result = intakeResponseSchema.safeParse({ lines: [] });
    expect(result.success).toBe(false);
  });
});