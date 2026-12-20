export type ProviderId =
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'mistral'
  | 'deepseek'
  | 'groq_llama';

export type TaskType =
  | 'chat'
  | 'classification'
  | 'summarisation'
  | 'code_generation'
  | 'rag_qa'
  | 'agentic';

export type QualityRequirement =
  | 'must_stay_frontier'
  | 'good_enough'
  | 'cheapest_that_works';

export interface ModelPricing {
  id: string;
  provider: ProviderId;
  name: string;
  tier: 'flagship' | 'mid' | 'small';
  inputPer1M: number;
  outputPer1M: number;
  cacheWritePer1M?: number;
  cacheReadPer1M?: number;
  batchDiscountPct: number; // e.g., 0.50 for 50% off, 0 if unsupported
  taskQuality: Record<TaskType, 1 | 2 | 3>; // 3 = frontier, 2 = solid, 1 = basic
}

export interface WorkloadLine {
  id: string;
  label: string;
  provider: ProviderId;
  modelId: string;
  requestsPerMonth: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  repeatedPrefixPct: number; // 0 to 100
  batchablePct: number;      // 0 to 100
  inferredFields?: string[]; // Populated by AI intake for UI badges
}

export interface LeverBreakdown {
  downgradeSavings: number;
  cachingSavings: number;
  batchSavings: number;
  routingSavings: number;
  committedCapacitySavings: number; // Flat 20% Meterline discount
}

export interface ModelOption {
  modelId: string;
  name: string;
  provider: ProviderId;
  monthlyCost: number;
  qualityTier: 1 | 2 | 3;
  tradeOff: string;
}

export interface LineResult {
  lineId: string;
  label: string;
  currentModel: ModelPricing;
  recommendedModel: ModelPricing;
  currentMonthlyCost: number;
  optimizedMonthlyCost: number;
  totalMonthlySavings: number;
  levers: LeverBreakdown;
  reason: string;
  topOptions: ModelOption[];
}

export interface OptimizationReport {
  id?: string;
  lines: LineResult[];
  currentMonthlySpend: number;
  optimizedMonthlySpend: number;
  monthlySavings: number;
  annualSavings: number;
  totalLevers: LeverBreakdown;
  createdAt: string;
}