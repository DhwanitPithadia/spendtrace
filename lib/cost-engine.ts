import { MODELS, getModelById } from './pricing';
import {
  LeverBreakdown,
  LineResult,
  ModelOption,
  ModelPricing,
  OptimizationReport,
  QualityRequirement,
  WorkloadLine,
} from './types';

export const METERLINE_COMMITTED_DISCOUNT = 0.2;
export const ROUTING_EASY_SHARE = 0.6;

function minQualityFor(req: QualityRequirement): 1 | 2 | 3 {
  if (req === 'must_stay_frontier') return 3;
  if (req === 'good_enough') return 2;
  return 1;
}

export function calculateBaseMonthlyCost(
  model: ModelPricing,
  requestsPerMonth: number,
  avgInputTokens: number,
  avgOutputTokens: number
): number {
  const inputM = (requestsPerMonth * avgInputTokens) / 1_000_000;
  const outputM = (requestsPerMonth * avgOutputTokens) / 1_000_000;
  return inputM * model.inputPer1M + outputM * model.outputPer1M;
}

export function optimizeLine(line: WorkloadLine): LineResult {
  const currentModel = getModelById(line.modelId) ?? MODELS[0];
  const minQ = minQualityFor(line.qualityRequirement);

  const currentMonthlyCost = calculateBaseMonthlyCost(
    currentModel,
    line.requestsPerMonth,
    line.avgInputTokens,
    line.avgOutputTokens
  );

  // Eligible models that meet the quality requirement for this task type
  const eligible = MODELS.filter((m) => m.taskQuality[line.taskType] >= minQ).sort(
    (a, b) =>
      calculateBaseMonthlyCost(a, line.requestsPerMonth, line.avgInputTokens, line.avgOutputTokens) -
      calculateBaseMonthlyCost(b, line.requestsPerMonth, line.avgInputTokens, line.avgOutputTokens)
  );

  const recommendedModel = eligible[0] ?? currentModel;
  const costAfterDowngrade = Math.min(
    currentMonthlyCost,
    calculateBaseMonthlyCost(
      recommendedModel,
      line.requestsPerMonth,
      line.avgInputTokens,
      line.avgOutputTokens
    )
  );

  // Lever 1: Model downgrade
  const downgradeSavings = Math.max(0, currentMonthlyCost - costAfterDowngrade);

  // Lever 2: Prompt caching (applied to the RECOMMENDED model, never the old one)
  let cachingSavings = 0;
  const prefixRatio = Math.max(0, Math.min(1, line.repeatedPrefixPct / 100));
  if (prefixRatio > 0 && recommendedModel.cacheReadPer1M !== undefined) {
    const inputM = (line.requestsPerMonth * line.avgInputTokens) / 1_000_000;
    const cachedInputM = inputM * prefixRatio;
    const normalInputCost = cachedInputM * recommendedModel.inputPer1M;
    const cachedInputCost = cachedInputM * recommendedModel.cacheReadPer1M;
    cachingSavings = Math.max(0, normalInputCost - cachedInputCost);
  }
  const costAfterCaching = Math.max(0, costAfterDowngrade - cachingSavings);

  // Lever 3: Batch pricing (applied to remaining spend after caching)
  const batchRatio = Math.max(0, Math.min(1, line.batchablePct / 100));
  const batchSavings =
    batchRatio > 0 && recommendedModel.batchDiscountPct > 0
      ? costAfterCaching * batchRatio * recommendedModel.batchDiscountPct
      : 0;
  const costAfterBatch = Math.max(0, costAfterCaching - batchSavings);

  // Lever 4: Routing (60% easy requests to cheapest small model if recommended is tier > 1)
  let routingSavings = 0;
  const cheapestOverall = [...MODELS].sort(
    (a, b) =>
      calculateBaseMonthlyCost(a, line.requestsPerMonth, line.avgInputTokens, line.avgOutputTokens) -
      calculateBaseMonthlyCost(b, line.requestsPerMonth, line.avgInputTokens, line.avgOutputTokens)
  )[0];

  if (recommendedModel.tier !== 'small' && cheapestOverall.id !== recommendedModel.id) {
    const smallFullCost = calculateBaseMonthlyCost(
      cheapestOverall,
      line.requestsPerMonth,
      line.avgInputTokens,
      line.avgOutputTokens
    );
    const recFullCost = calculateBaseMonthlyCost(
      recommendedModel,
      line.requestsPerMonth,
      line.avgInputTokens,
      line.avgOutputTokens
    );
    if (smallFullCost < recFullCost) {
      const ratio = 1 - smallFullCost / recFullCost;
      routingSavings = Math.max(0, costAfterBatch * ROUTING_EASY_SHARE * ratio);
    }
  }
  const costAfterRouting = Math.max(0, costAfterBatch - routingSavings);

  // Lever 5: Meterline committed capacity (flat 20% discount on top)
  const committedCapacitySavings = costAfterRouting * METERLINE_COMMITTED_DISCOUNT;
  const optimizedMonthlyCost = Math.max(0, costAfterRouting - committedCapacitySavings);
  const totalMonthlySavings = Math.max(0, currentMonthlyCost - optimizedMonthlyCost);

  // Build top 3 options for comparison
  const topOptions: ModelOption[] = eligible.slice(0, 3).map((m) => {
    const monthlyCost = calculateBaseMonthlyCost(
      m,
      line.requestsPerMonth,
      line.avgInputTokens,
      line.avgOutputTokens
    );
    let tradeOff = 'Balanced cost and quality.';
    if (m.id === recommendedModel.id) tradeOff = 'Lowest cost meeting your quality bar.';
    else if (m.tier === 'flagship') tradeOff = 'Highest quality headroom at higher token cost.';
    else if (m.cacheReadPer1M !== undefined) tradeOff = 'Strong prompt caching discount for long prefixes.';

    return {
      modelId: m.id,
      name: m.name,
      provider: m.provider,
      monthlyCost,
      qualityTier: m.taskQuality[line.taskType],
      tradeOff,
    };
  });

  const reason =
    downgradeSavings > 0
      ? `Switching from ${currentModel.name} to ${recommendedModel.name} meets your ${line.qualityRequirement.replaceAll('_', ' ')} bar for ${line.taskType.replaceAll('_', ' ')} while cutting base token spend.`
      : `${currentModel.name} is already the lowest-cost option for your quality bar; savings come from caching, batching, and committed capacity.`;

  return {
    lineId: line.id,
    label: line.label,
    currentModel,
    recommendedModel,
    currentMonthlyCost,
    optimizedMonthlyCost,
    totalMonthlySavings,
    levers: {
      downgradeSavings,
      cachingSavings,
      batchSavings,
      routingSavings,
      committedCapacitySavings,
    },
    reason,
    topOptions,
  };
}

export function runOptimization(lines: WorkloadLine[],createdAt?:string): OptimizationReport {
  const results = lines.map(optimizeLine);
  const currentMonthlySpend = results.reduce((sum, r) => sum + r.currentMonthlyCost, 0);
  const optimizedMonthlySpend = results.reduce((sum, r) => sum + r.optimizedMonthlyCost, 0);
  const monthlySavings = Math.max(0, currentMonthlySpend - optimizedMonthlySpend);

  const totalLevers: LeverBreakdown = results.reduce(
    (acc, r) => ({
      downgradeSavings: acc.downgradeSavings + r.levers.downgradeSavings,
      cachingSavings: acc.cachingSavings + r.levers.cachingSavings,
      batchSavings: acc.batchSavings + r.levers.batchSavings,
      routingSavings: acc.routingSavings + r.levers.routingSavings,
      committedCapacitySavings: acc.committedCapacitySavings + r.levers.committedCapacitySavings,
    }),
    {
      downgradeSavings: 0,
      cachingSavings: 0,
      batchSavings: 0,
      routingSavings: 0,
      committedCapacitySavings: 0,
    }
  );

  return {
    lines: results,
    currentMonthlySpend,
    optimizedMonthlySpend,
    monthlySavings,
    annualSavings: monthlySavings * 12,
    totalLevers,
    createdAt: createdAt ?? '',
  };
}