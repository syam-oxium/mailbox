'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { Bold, Italic, Strikethrough, Code, Link2 } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent, cn } from '@email-platform/ui';
import type { InlineMark } from './composer-format';

/**
 * The animated "pill" formatting toolbar, adapted from the reference AI prompt-box's toggle pills to
 * our beige/serif tokens. Each control is an icon button that plays a framer-motion rotate + scale on
 * press (the reference's toggle feel), with the label expanding in on hover/focus (the reference's
 * AnimatePresence width-expanding label). A gradient divider — the reference's `CustomDivider`,
 * recoloured to our `border`/`primary` — separates the emphasis marks from the link control.
 *
 * These are FUNCTIONAL: the parent wraps/toggles the textarea selection with the corresponding marks.
 * The reference's AI toggles (Search/Think/Canvas) and voice recorder are intentionally dropped.
 */

/** One pill control's static description. */
interface PillDef {
  key: InlineMark | 'link';
  label: string;
  Icon: typeof Bold;
  /** Shown in the tooltip; the keyboard hint for the two shortcutted marks. */
  shortcut?: string;
}

const EMPHASIS_PILLS: PillDef[] = [
  { key: 'bold', label: 'Bold', Icon: Bold, shortcut: '⌘B' },
  { key: 'italic', label: 'Italic', Icon: Italic, shortcut: '⌘I' },
  { key: 'strike', label: 'Strikethrough', Icon: Strikethrough },
  { key: 'code', label: 'Inline code', Icon: Code },
];

const LINK_PILL: PillDef = { key: 'link', label: 'Link', Icon: Link2 };

export interface FormattingToolbarProps {
  disabled?: boolean;
  /** Apply one of the four emphasis marks to the current selection. */
  onMark: (mark: InlineMark) => void;
  /** Open the link dialog. */
  onLink: () => void;
}

/** A single animated pill button: rotate/scale on tap, expanding label on hover/focus. */
function Pill({
  def,
  disabled,
  onActivate,
}: {
  def: PillDef;
  disabled?: boolean;
  onActivate: () => void;
}) {
  const { label, Icon, shortcut } = def;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <motion.button
          type="button"
          disabled={disabled}
          aria-label={label}
          onClick={onActivate}
          // The reference's press feel: a small rotate + scale on tap, springing back.
          whileTap={{ scale: 0.9, rotate: -8 }}
          transition={{ type: 'spring', stiffness: 500, damping: 24 }}
          className={cn(
            'group flex h-8 items-center gap-1 rounded-full px-2 text-muted-foreground',
            'transition-colors hover:bg-accent hover:text-foreground',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            'disabled:pointer-events-none disabled:opacity-50',
          )}
        >
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          {/* The expanding-label feel: the label animates its width in on hover/focus. */}
          <AnimatePresence initial={false}>
            <motion.span
              key="label"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 'auto', opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="hidden overflow-hidden whitespace-nowrap text-xs font-medium group-hover:inline-block group-focus-visible:inline-block"
            >
              {label}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut ? ` (${shortcut})` : ''}
      </TooltipContent>
    </Tooltip>
  );
}

export function FormattingToolbar({ disabled, onMark, onLink }: FormattingToolbarProps) {
  return (
    <motion.div
      role="toolbar"
      aria-label="Text formatting"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={{ duration: 0.18 }}
      className="flex items-center gap-0.5"
    >
      {EMPHASIS_PILLS.map((def) => (
        <Pill
          key={def.key}
          def={def}
          disabled={disabled}
          onActivate={() => onMark(def.key as InlineMark)}
        />
      ))}
      {/* The reference's gradient CustomDivider, recoloured from its accent to ours. */}
      <span
        aria-hidden="true"
        className="mx-1 h-5 w-px bg-gradient-to-b from-transparent via-primary/40 to-transparent"
      />
      <Pill def={LINK_PILL} disabled={disabled} onActivate={onLink} />
    </motion.div>
  );
}
