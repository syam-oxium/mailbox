import { beforeEach, describe, expect, it } from 'vitest';
import { createCrm } from '../../src';
import type { CrmService } from '../../src/application/crm-service';
import { DEFAULT_STAGES, pipelineValueMinor } from '../../src/domain/pipeline';

describe('CrmPipelineService', () => {
  const NOW = new Date('2026-08-25T10:00:00.000Z');
  let crm: CrmService;

  beforeEach(() => {
    crm = createCrm({ clock: { now: () => NOW } }).service;
  });

  it('seeds a new pipeline with the default stage set, in order', async () => {
    const pipeline = await crm.pipelines.createPipeline('Sales', 'EUR');
    const stages = await crm.pipelines.listStages(pipeline.id);
    expect(stages.map((s) => s.name)).toEqual(DEFAULT_STAGES.map((s) => s.name));
    expect(stages.map((s) => s.position)).toEqual([0, 1, 2, 3, 4]);
    expect(pipeline.currency).toBe('EUR');
  });

  it('lands a new deal in the first stage', async () => {
    const pipeline = await crm.pipelines.createPipeline('Sales');
    const first = (await crm.pipelines.listStages(pipeline.id))[0]!;
    const deal = await crm.pipelines.createDeal({ pipelineId: pipeline.id, title: 'Renewal' });
    expect(deal).toMatchObject({
      stageId: first.id,
      status: 'open',
      valueMinor: 0,
      contactId: null,
    });
  });

  it('rejects a stage from a different pipeline', async () => {
    const sales = await crm.pipelines.createPipeline('Sales');
    const support = await crm.pipelines.createPipeline('Support');
    const foreign = (await crm.pipelines.listStages(support.id))[0]!;
    const deal = await crm.pipelines.createDeal({ pipelineId: sales.id, title: 'Renewal' });

    await expect(crm.pipelines.moveDeal(deal.id, foreign.id)).rejects.toThrow(/does not belong/);
  });

  it('moves a deal across stages', async () => {
    const pipeline = await crm.pipelines.createPipeline('Sales');
    const stages = await crm.pipelines.listStages(pipeline.id);
    const deal = await crm.pipelines.createDeal({ pipelineId: pipeline.id, title: 'Renewal' });

    const moved = await crm.pipelines.moveDeal(deal.id, stages[2]!.id);
    expect(moved.stageId).toBe(stages[2]!.id);
  });

  it('stamps a close date when a deal is won and clears it on reopen', async () => {
    const pipeline = await crm.pipelines.createPipeline('Sales');
    const deal = await crm.pipelines.createDeal({ pipelineId: pipeline.id, title: 'Renewal' });

    const won = await crm.pipelines.setDealStatus(deal.id, 'won');
    expect(won).toMatchObject({ status: 'won', closedAt: NOW.toISOString() });
    expect(await crm.pipelines.setDealStatus(deal.id, 'open')).toMatchObject({
      status: 'open',
      closedAt: undefined,
    });
  });

  it('rejects a negative deal value', async () => {
    const pipeline = await crm.pipelines.createPipeline('Sales');
    await expect(
      crm.pipelines.createDeal({ pipelineId: pipeline.id, title: 'Renewal', valueMinor: -1 }),
    ).rejects.toThrow(/zero or more/);
  });

  it('will not delete a stage that still holds deals', async () => {
    const pipeline = await crm.pipelines.createPipeline('Sales');
    const first = (await crm.pipelines.listStages(pipeline.id))[0]!;
    await crm.pipelines.createDeal({ pipelineId: pipeline.id, title: 'Renewal' });

    await expect(crm.pipelines.deleteStage(first.id)).rejects.toThrow(/Move the deals out/);
  });

  it('forecasts open deals only', async () => {
    const pipeline = await crm.pipelines.createPipeline('Sales');
    const open = await crm.pipelines.createDeal({
      pipelineId: pipeline.id,
      title: 'A',
      valueMinor: 1000,
    });
    const won = await crm.pipelines.createDeal({
      pipelineId: pipeline.id,
      title: 'B',
      valueMinor: 5000,
    });
    await crm.pipelines.setDealStatus(won.id, 'won');

    const deals = await crm.pipelines.listDeals(pipeline.id);
    expect(pipelineValueMinor(deals)).toBe(1000);
    expect(pipelineValueMinor(deals, 'won')).toBe(5000);
    expect(open.valueMinor).toBe(1000);
  });
});
