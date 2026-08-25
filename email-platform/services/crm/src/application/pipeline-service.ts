/**
 * SYS-CRM-003 — sales pipelines and deals.
 */

import { NotFoundError, ValidationError } from '@email-platform/domain-core';
import {
  compareStages,
  DEFAULT_STAGES,
  moveToStage,
  setDealStatus,
  type Deal,
  type DealStatus,
  type Pipeline,
  type PipelineStage,
} from '../domain/pipeline';
import type { Clock, CrmRepo, IdGenerator } from '../ports/outbound/repositories';

export interface PipelineDeps {
  repo: CrmRepo;
  clock: Clock;
  ids: IdGenerator;
}

export interface CreateDealInput {
  pipelineId: string;
  stageId?: string;
  contactId?: string | null;
  conversationId?: string;
  assignedTo?: string;
  title: string;
  valueMinor?: number;
  notes?: string;
  expectedCloseDate?: string;
}

export class CrmPipelineService {
  constructor(private readonly deps: PipelineDeps) {}

  async listPipelines(): Promise<Pipeline[]> {
    const pipelines = await this.deps.repo.pipelines.list();
    return pipelines.sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  }

  async getPipeline(id: string): Promise<Pipeline> {
    const pipeline = await this.deps.repo.pipelines.get(id);
    if (!pipeline) throw new NotFoundError(`Pipeline ${id} not found.`);
    return pipeline;
  }

  /** Creates the pipeline together with its default stage set — a stageless board is unusable. */
  async createPipeline(name: string, currency = 'USD'): Promise<Pipeline> {
    const trimmed = name.trim();
    if (!trimmed) throw new ValidationError('Enter a pipeline name.');
    const at = this.deps.clock.now().toISOString();
    const pipeline: Pipeline = {
      id: this.deps.ids.next('pip'),
      name: trimmed,
      currency,
      createdAt: at,
    };
    await this.deps.repo.pipelines.save(pipeline);
    for (const [index, stage] of DEFAULT_STAGES.entries()) {
      await this.deps.repo.stages.save({
        id: this.deps.ids.next('stg'),
        pipelineId: pipeline.id,
        name: stage.name,
        position: index,
        color: stage.color,
        createdAt: at,
      });
    }
    return pipeline;
  }

  async listStages(pipelineId: string): Promise<PipelineStage[]> {
    const stages = await this.deps.repo.stages.list();
    return stages.filter((s) => s.pipelineId === pipelineId).sort(compareStages);
  }

  async addStage(pipelineId: string, name: string, color = '#94a3b8'): Promise<PipelineStage> {
    const trimmed = name.trim();
    if (!trimmed) throw new ValidationError('Enter a stage name.');
    await this.getPipeline(pipelineId);
    const existing = await this.listStages(pipelineId);
    const stage: PipelineStage = {
      id: this.deps.ids.next('stg'),
      pipelineId,
      name: trimmed,
      position: existing.length,
      color,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.stages.save(stage);
    return stage;
  }

  /** Refuses to strip a stage that still holds deals — they would become unreachable. */
  async deleteStage(stageId: string): Promise<void> {
    const deals = await this.deps.repo.deals.list();
    if (deals.some((d) => d.stageId === stageId)) {
      throw new ValidationError('Move the deals out of this stage before deleting it.');
    }
    await this.deps.repo.stages.delete(stageId);
  }

  async listDeals(pipelineId?: string): Promise<Deal[]> {
    const deals = await this.deps.repo.deals.list();
    const scoped = pipelineId ? deals.filter((d) => d.pipelineId === pipelineId) : deals;
    return scoped.sort(
      (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
    );
  }

  async getDeal(id: string): Promise<Deal> {
    const deal = await this.deps.repo.deals.get(id);
    if (!deal) throw new NotFoundError(`Deal ${id} not found.`);
    return deal;
  }

  async createDeal(input: CreateDealInput): Promise<Deal> {
    const title = input.title.trim();
    if (!title) throw new ValidationError('Enter a deal title.');
    const stages = await this.listStages(input.pipelineId);
    if (stages.length === 0) throw new ValidationError('This pipeline has no stages yet.');
    const stageId = input.stageId ?? stages[0]!.id;
    if (!stages.some((s) => s.id === stageId)) {
      throw new ValidationError('That stage does not belong to this pipeline.');
    }
    const valueMinor = Math.round(input.valueMinor ?? 0);
    if (!Number.isFinite(valueMinor) || valueMinor < 0) {
      throw new ValidationError('Enter a deal value of zero or more.');
    }

    const at = this.deps.clock.now().toISOString();
    const deal: Deal = {
      id: this.deps.ids.next('dl'),
      pipelineId: input.pipelineId,
      stageId,
      contactId: input.contactId ?? null,
      conversationId: input.conversationId,
      assignedTo: input.assignedTo,
      title,
      valueMinor,
      notes: input.notes?.trim() || undefined,
      expectedCloseDate: input.expectedCloseDate || undefined,
      status: 'open',
      createdAt: at,
      updatedAt: at,
    };
    await this.deps.repo.deals.save(deal);
    return deal;
  }

  async updateDeal(id: string, patch: Partial<Omit<CreateDealInput, 'pipelineId'>>): Promise<Deal> {
    const deal = await this.getDeal(id);
    const at = this.deps.clock.now().toISOString();
    const next: Deal = { ...deal, updatedAt: at };
    if (patch.title !== undefined) {
      const title = patch.title.trim();
      if (!title) throw new ValidationError('Enter a deal title.');
      next.title = title;
    }
    if (patch.valueMinor !== undefined) {
      const valueMinor = Math.round(patch.valueMinor);
      if (!Number.isFinite(valueMinor) || valueMinor < 0) {
        throw new ValidationError('Enter a deal value of zero or more.');
      }
      next.valueMinor = valueMinor;
    }
    if (patch.contactId !== undefined) next.contactId = patch.contactId;
    if (patch.conversationId !== undefined) next.conversationId = patch.conversationId;
    if (patch.assignedTo !== undefined) next.assignedTo = patch.assignedTo;
    if (patch.notes !== undefined) next.notes = patch.notes.trim() || undefined;
    if (patch.expectedCloseDate !== undefined) {
      next.expectedCloseDate = patch.expectedCloseDate || undefined;
    }
    if (patch.stageId !== undefined) {
      const stages = await this.listStages(deal.pipelineId);
      if (!stages.some((s) => s.id === patch.stageId)) {
        throw new ValidationError('That stage does not belong to this pipeline.');
      }
      next.stageId = patch.stageId;
    }
    await this.deps.repo.deals.save(next);
    return next;
  }

  /** Board drag-and-drop. */
  async moveDeal(dealId: string, stageId: string): Promise<Deal> {
    const deal = await this.getDeal(dealId);
    const stages = await this.listStages(deal.pipelineId);
    if (!stages.some((s) => s.id === stageId)) {
      throw new ValidationError('That stage does not belong to this pipeline.');
    }
    const moved = moveToStage(deal, stageId, this.deps.clock.now().toISOString());
    if (moved !== deal) await this.deps.repo.deals.save(moved);
    return moved;
  }

  async setDealStatus(dealId: string, status: DealStatus): Promise<Deal> {
    const deal = await this.getDeal(dealId);
    const updated = setDealStatus(deal, status, this.deps.clock.now().toISOString());
    if (updated !== deal) await this.deps.repo.deals.save(updated);
    return updated;
  }

  async deleteDeal(id: string): Promise<void> {
    await this.getDeal(id);
    await this.deps.repo.deals.delete(id);
  }
}
