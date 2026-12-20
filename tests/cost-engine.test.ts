import { describe, expect, it } from 'vitest';
import { calculateBaseMonthlyCost, optimizeLine, runOptimization } from '../lib/cost-engine';
import { getModelById } from '../lib/pricing';
import { WorkloadLine } from '../lib/types';

const baseLine: WorkloadLine = {
  id: 'line-1',
  label: 'Support Bot',
  provider: 'openai',
  modelId: 'gpt-4o',
  requestsPerMonth: 100_000,
  avgInputTokens: 1_000,
  avgOutputTokens: 200,
  taskType: 'chat',
  qualityRequirement: 'good_enough',
  repeatedPrefixPct: 50,
  batchablePct: 20,
};

describe('cost-engine', () => {
  it('calculates baseline monthly cost accurately', () => {
    const model = getModelById('gpt-4o')!;
    // 100M input tokens * $2.50 + 20M output tokens * $10.00 = $250 + $200 = $450
    const cost = calculateBaseMonthlyCost(model, 100_000, 1_000, 200);
    expect(cost).toBeCloseTo(450, 2);
  });

  it('never double-counts levers (sum of levers equals total savings)', () => {
    const result = optimizeLine(baseLine);
    const leverSum =
      result.levers.downgradeSavings +
      result.levers.cachingSavings +
      result.levers.batchSavings +
      result.levers.routingSavings +
      result.levers.committedCapacitySavings;

    expect(leverSum).toBeCloseTo(result.totalMonthlySavings, 4);
    expect(result.optimizedMonthlyCost).toBeCloseTo(
      result.currentMonthlyCost - result.totalMonthlySavings,
      4
    );
  });

  it('respects must_stay_frontier quality requirement', () => {
    const frontierLine: WorkloadLine = { ...baseLine, qualityRequirement: 'must_stay_frontier' };
    const result = optimizeLine(frontierLine);
    expect(result.recommendedModel.taskQuality.chat).toBe(3);
  });

  it('applies zero caching savings when repeatedPrefixPct is 0', () => {
    const noCacheLine: WorkloadLine = { ...baseLine, repeatedPrefixPct: 0 };
    const result = optimizeLine(noCacheLine);
    expect(result.levers.cachingSavings).toBe(0);
  });

  it('applies zero batch savings when batchablePct is 0', () => {
    const noBatchLine: WorkloadLine = { ...baseLine, batchablePct: 0 };
    const result = optimizeLine(noBatchLine);
    expect(result.levers.batchSavings).toBe(0);
  });

  it('aggregates multi-line workloads and computes annual savings', () => {
    const report = runOptimization([
      baseLine,
      { ...baseLine, id: 'line-2', label: 'Ticket Tagger', taskType: 'classification', requestsPerMonth: 200_000 },
    ]);
    expect(report.lines).toHaveLength(2);
    expect(report.annualSavings).toBeCloseTo(report.monthlySavings * 12, 2);
  });
});