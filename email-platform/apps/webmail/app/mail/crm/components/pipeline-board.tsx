'use client';

import { useState, useTransition } from 'react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  cn,
} from '@email-platform/ui';
import { MoreVertical } from 'lucide-react';
import { moveDealAction, setDealStatusAction, deleteDealAction } from '../actions';
import type { ContactVM, DealVM, PipelineVM } from '../crm-lib';
import { NewDealDialog } from './pipeline-dialogs';

/** One pipeline's Kanban board. HTML5 drag & drop between stage columns — same as the Tasks board. */
export function PipelineBoard({
  pipeline,
  contacts,
}: {
  pipeline: PipelineVM;
  contacts: ContactVM[];
}) {
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const onDrop = (stageId: string) => (event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(null);
    const dealId = event.dataTransfer.getData('text/crm-deal');
    if (!dealId) return;
    startTransition(async () => {
      await moveDealAction(dealId, stageId);
    });
  };

  return (
    <section aria-label={pipeline.name}>
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-serif text-xl">{pipeline.name}</h2>
        <p className="text-sm text-muted-foreground">{pipeline.openValue} open</p>
        <div className="ml-auto">
          <NewDealDialog pipeline={pipeline} contacts={contacts} />
        </div>
      </header>

      <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-soft">
        {pipeline.stages.map((stage) => {
          const deals = pipeline.deals.filter((deal) => deal.stageId === stage.id);
          return (
            <div
              key={stage.id}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDragOver(stage.id);
              }}
              onDragLeave={() => setDragOver((current) => (current === stage.id ? null : current))}
              onDrop={onDrop(stage.id)}
              className={cn(
                'flex w-64 shrink-0 flex-col rounded-2xl border border-border bg-muted/40 transition-colors',
                dragOver === stage.id && 'border-primary/50 bg-primary/5',
              )}
            >
              <header className="flex items-center gap-2 px-3 py-2.5">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: stage.color }}
                  aria-hidden="true"
                />
                <h3 className="text-sm font-medium">{stage.name}</h3>
                <span className="text-xs text-muted-foreground">{deals.length}</span>
              </header>
              <div className="space-y-2 px-2 pb-2">
                {deals.map((deal) => (
                  <DealCard key={deal.id} deal={deal} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function DealCard({ deal }: { deal: DealVM }) {
  const [, startTransition] = useTransition();

  const act = (run: () => Promise<void>) => startTransition(() => void run());

  return (
    <article
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/crm-deal', deal.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      className={cn(
        'cursor-grab rounded-xl border border-border bg-background p-2.5 shadow-sm active:cursor-grabbing',
        deal.status !== 'open' && 'opacity-60',
      )}
    >
      <div className="flex items-start gap-1">
        <h4 className="min-w-0 flex-1 text-sm font-medium leading-snug">{deal.title}</h4>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-6 shrink-0"
              aria-label={`Actions for ${deal.title}`}
            >
              <MoreVertical className="size-3.5" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {deal.status !== 'won' && (
              <DropdownMenuItem onSelect={() => act(() => setDealStatusAction(deal.id, 'won'))}>
                Mark won
              </DropdownMenuItem>
            )}
            {deal.status !== 'lost' && (
              <DropdownMenuItem onSelect={() => act(() => setDealStatusAction(deal.id, 'lost'))}>
                Mark lost
              </DropdownMenuItem>
            )}
            {deal.status !== 'open' && (
              <DropdownMenuItem onSelect={() => act(() => setDealStatusAction(deal.id, 'open'))}>
                Reopen
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => act(() => deleteDealAction(deal.id))}>
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <p className="mt-1 text-sm">{deal.value}</p>
      {deal.contactName && (
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{deal.contactName}</p>
      )}
      {deal.status !== 'open' && (
        <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
          {deal.status}
        </p>
      )}
    </article>
  );
}
