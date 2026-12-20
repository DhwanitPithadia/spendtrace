import { z } from 'zod';

export const providerSchema = z.enum([
  'openai',
  'anthropic',
  'google',
  'mistral',
  'deepseek',
  'groq_llama',
]);

export const taskTypeSchema = z.enum([
  'chat',
  'classification',
  'summarisation',
  'code_generation',
  'rag_qa',
  'agentic',
]);

export const qualityRequirementSchema = z.enum([
  'must_stay_frontier',
  'good_enough',
  'cheapest_that_works',
]);

export const workloadLineSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(80),
  provider: providerSchema,
  modelId: z.string().min(1),
  requestsPerMonth: z.number().int().positive().max(1_000_000_000),
  avgInputTokens: z.number().int().positive().max(200_000),
  avgOutputTokens: z.number().int().positive().max(100_000),
  taskType: taskTypeSchema,
  qualityRequirement: qualityRequirementSchema,
  repeatedPrefixPct: z.number().min(0).max(100),
  batchablePct: z.number().min(0).max(100),
  inferredFields: z.array(z.string()).optional(),
});

export const intakeResponseSchema = z.object({
  lines: z.array(workloadLineSchema).min(1).max(10),
  notes: z.string().max(300).optional(),
});

export type ValidatedIntakeResponse = z.infer<typeof intakeResponseSchema>;