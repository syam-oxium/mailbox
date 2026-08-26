'use client';

/**
 * On-canvas rendering of a fillable field, per type, painted in its recipient role's identity
 * colour (green with an "Assign" hint when the role is missing). Fields are design-time
 * placeholders here — recipients fill them from the public sign page.
 */

import {
  Calendar,
  ChevronDown,
  CircleDot,
  PenLine,
  Type as TypeIcon,
} from 'lucide-react';
import type { FieldBlock } from '@email-platform/doc-authoring/domain/blocks';
import { fieldTypeLabel } from './block-ops';
import { useEditor } from './editor-context';

const UNASSIGNED_COLOR = '#0f9d6a';

export function roleTint(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `rgba(107, 114, 128, ${alpha})`;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function FieldView({ block }: { block: FieldBlock }) {
  const { doc } = useEditor();
  const role = doc.roles.find((r) => r.id === block.roleId);
  const color = role?.color ?? UNASSIGNED_COLOR;

  return (
    <div className="py-0.5">
      <p
        className="mb-0.5 truncate text-[10px] font-semibold uppercase tracking-wide"
        style={{ color }}
      >
        {role?.name ?? 'Assign a recipient'} · {block.label}
        {block.required && ' *'}
      </p>
      <div className="relative inline-block max-w-full align-top">
        <FieldBody block={block} color={color} />
        {block.required && (
          <span
            aria-hidden="true"
            className="absolute right-0 top-0 border-l-[10px] border-t-[10px] border-l-transparent"
            style={{ borderTopColor: '#e8833a' }}
          />
        )}
      </div>
    </div>
  );
}

function FieldBody({ block, color }: { block: FieldBlock; color: string }) {
  const frame = {
    border: `1.5px solid ${color}`,
    backgroundColor: roleTint(color, 0.07),
  };
  switch (block.fieldType) {
    case 'signature':
      return (
        <div className="flex h-16 items-center justify-center gap-2 rounded-md" style={frame}>
          <PenLine className="size-4" style={{ color }} aria-hidden="true" />
          <span className="text-sm italic text-muted-foreground">Signature</span>
        </div>
      );
    case 'initials':
      return (
        <div
          className="flex h-12 w-28 items-center justify-center gap-1.5 rounded-md"
          style={frame}
        >
          <span className="text-xs font-semibold" style={{ color }}>
            IN
          </span>
          <span className="text-xs italic text-muted-foreground">Initials</span>
        </div>
      );
    case 'date':
      return (
        <div className="flex h-9 w-44 items-center gap-2 rounded-md px-2.5" style={frame}>
          <Calendar className="size-3.5 shrink-0" style={{ color }} aria-hidden="true" />
          <span className="text-xs text-muted-foreground">MM / DD / YYYY</span>
        </div>
      );
    case 'checkbox':
      return (
        <div className="flex items-center gap-2 py-0.5">
          <span
            className="inline-block size-[18px] rounded-[4px]"
            style={{ border: `2px solid ${color}`, backgroundColor: roleTint(color, 0.07) }}
          />
          <span className="text-sm text-muted-foreground">{block.label}</span>
        </div>
      );
    case 'radio':
      return (
        <div className="space-y-1 py-0.5">
          {(block.options ?? []).map((option, i) => (
            <div key={i} className="flex items-center gap-2">
              <CircleDot className="size-4" style={{ color }} aria-hidden="true" />
              <span className="text-sm">{option}</span>
            </div>
          ))}
        </div>
      );
    case 'dropdown':
      return (
        <div
          className="flex h-9 w-56 items-center justify-between rounded-md px-2.5"
          style={frame}
        >
          <span className="truncate text-xs text-muted-foreground">
            {block.placeholder || 'Select an option'}
          </span>
          <ChevronDown className="size-3.5 shrink-0" style={{ color }} aria-hidden="true" />
        </div>
      );
    default:
      return (
        <div className="flex h-9 items-center gap-2 rounded-md px-2.5" style={frame}>
          <TypeIcon className="size-3.5 shrink-0" style={{ color }} aria-hidden="true" />
          <span className="truncate text-xs text-muted-foreground">
            {block.placeholder || fieldTypeLabel(block.fieldType)}
          </span>
        </div>
      );
  }
}
