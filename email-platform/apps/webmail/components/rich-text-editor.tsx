'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { cn } from '@email-platform/ui';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code2,
  Link2,
  RemoveFormatting,
  Type,
  ChevronDown,
  Pilcrow,
  Check,
} from 'lucide-react';

/**
 * Accessible rich-text editor (Doc-2 UI-COMP-002): a contentEditable surface with a keyboard-operable
 * formatting toolbar (role="toolbar" + roving tabindex, no focus trap) AND a Notion-style floating
 * "bubble" toolbar that appears above a text selection. The HTML value is mirrored into a hidden input
 * so a normal <form> submit carries the body. Only sanitizer-safe structural formatting is offered
 * (bold/italic/underline/strike, headings, lists, quote, code, link), so what you format is exactly
 * what survives rendering — no silently-dropped styles.
 */

type Cmd =
  | { kind: 'inline'; cmd: string; label: string; icon: typeof Bold; shortcut?: string }
  | { kind: 'block'; block: string; label: string; icon: typeof Heading1 }
  | { kind: 'list'; cmd: string; label: string; icon: typeof List }
  | { kind: 'link'; label: string; icon: typeof Link2 }
  | { kind: 'clear'; label: string; icon: typeof RemoveFormatting }
  | { kind: 'sep' };

const TOOLS: Cmd[] = [
  { kind: 'inline', cmd: 'bold', label: 'Bold', icon: Bold, shortcut: '⌘B' },
  { kind: 'inline', cmd: 'italic', label: 'Italic', icon: Italic, shortcut: '⌘I' },
  { kind: 'inline', cmd: 'underline', label: 'Underline', icon: Underline, shortcut: '⌘U' },
  { kind: 'inline', cmd: 'strikeThrough', label: 'Strikethrough', icon: Strikethrough },
  { kind: 'sep' },
  { kind: 'block', block: 'h1', label: 'Heading 1', icon: Heading1 },
  { kind: 'block', block: 'h2', label: 'Heading 2', icon: Heading2 },
  { kind: 'block', block: 'h3', label: 'Heading 3', icon: Heading3 },
  { kind: 'sep' },
  { kind: 'list', cmd: 'insertUnorderedList', label: 'Bulleted list', icon: List },
  { kind: 'list', cmd: 'insertOrderedList', label: 'Numbered list', icon: ListOrdered },
  { kind: 'block', block: 'blockquote', label: 'Quote', icon: Quote },
  { kind: 'block', block: 'pre', label: 'Code block', icon: Code2 },
  { kind: 'sep' },
  { kind: 'link', label: 'Insert link', icon: Link2 },
  { kind: 'clear', label: 'Clear formatting', icon: RemoveFormatting },
];

const FOCUSABLE = TOOLS.filter((t) => t.kind !== 'sep');

/** "Turn into" block options for the block-type dropdown (matches the Notion Text menu). */
type BlockOption = {
  label: string;
  icon: typeof Type;
  kind: 'block' | 'list';
  value: string;
  /** queryCommand key used to show the current block as active. */
  match: string;
};

const BLOCK_OPTIONS: BlockOption[] = [
  { label: 'Text', icon: Pilcrow, kind: 'block', value: 'p', match: 'p' },
  { label: 'Heading 1', icon: Heading1, kind: 'block', value: 'h1', match: 'h1' },
  { label: 'Heading 2', icon: Heading2, kind: 'block', value: 'h2', match: 'h2' },
  { label: 'Heading 3', icon: Heading3, kind: 'block', value: 'h3', match: 'h3' },
  {
    label: 'Bulleted list',
    icon: List,
    kind: 'list',
    value: 'insertUnorderedList',
    match: 'insertUnorderedList',
  },
  {
    label: 'Numbered list',
    icon: ListOrdered,
    kind: 'list',
    value: 'insertOrderedList',
    match: 'insertOrderedList',
  },
  { label: 'Quote', icon: Quote, kind: 'block', value: 'blockquote', match: 'blockquote' },
  { label: 'Code', icon: Code2, kind: 'block', value: 'pre', match: 'pre' },
];

function exec(command: string, value?: string) {
  try {
    document.execCommand(command, false, value);
  } catch {
    /* execCommand unsupported (e.g. jsdom) — no-op */
  }
}

export function RichTextEditor({
  name,
  ariaLabel = 'Message',
  placeholder = 'Write your message…',
  minHeight = '12rem',
  initialHtml,
  className,
}: {
  name: string;
  ariaLabel?: string;
  placeholder?: string;
  minHeight?: string;
  initialHtml?: string;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const savedRange = useRef<Range | null>(null);
  const editorId = useId();
  const [html, setHtml] = useState('');
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [activeBtn, setActiveBtn] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [bubble, setBubble] = useState<{ top: number; left: number } | null>(null);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);

  const sync = useCallback(() => {
    setHtml(editorRef.current?.innerHTML ?? '');
  }, []);

  const refreshActive = useCallback(() => {
    const next: Record<string, boolean> = {};
    for (const cmd of ['bold', 'italic', 'underline', 'strikeThrough']) {
      try {
        next[cmd] = document.queryCommandState(cmd);
      } catch {
        next[cmd] = false;
      }
    }
    try {
      next.insertUnorderedList = document.queryCommandState('insertUnorderedList');
      next.insertOrderedList = document.queryCommandState('insertOrderedList');
      const block = (document.queryCommandValue('formatBlock') || '').toLowerCase();
      for (const b of ['h1', 'h2', 'h3', 'blockquote', 'pre']) next[b] = block === b;
    } catch {
      /* ignore */
    }
    setActive(next);
  }, []);

  // Position the floating bubble toolbar above a non-empty selection inside the editor.
  const updateBubble = useCallback(() => {
    const root = rootRef.current;
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!root || !editor || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setBubble(null);
      setBlockMenuOpen(false);
      return;
    }
    const range = sel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) {
      setBubble(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setBubble(null);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const top = rect.top - rootRect.top - 44;
    const left = Math.max(4, Math.min(rect.left - rootRect.left, root.clientWidth - 340));
    setBubble({ top: Math.max(2, top), left });
  }, []);

  useEffect(() => {
    const onSelection = () => {
      refreshActive();
      updateBubble();
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, [refreshActive, updateBubble]);

  // Preload a reply/forward body once on mount.
  useEffect(() => {
    const el = editorRef.current;
    if (initialHtml && el && !el.innerHTML) {
      el.innerHTML = initialHtml;
      setHtml(initialHtml);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusEditor = () => editorRef.current?.focus();

  const applyInline = (cmd: string) => {
    focusEditor();
    exec(cmd);
    sync();
    refreshActive();
  };

  const applyBlock = (option: BlockOption) => {
    focusEditor();
    if (option.kind === 'list') {
      exec(option.value);
    } else {
      const isActive = active[option.match];
      exec('formatBlock', isActive ? 'p' : option.value);
    }
    setBlockMenuOpen(false);
    sync();
    refreshActive();
  };

  const run = (tool: Cmd) => {
    if (tool.kind === 'sep') return;
    focusEditor();
    if (tool.kind === 'inline') exec(tool.cmd);
    else if (tool.kind === 'list') exec(tool.cmd);
    else if (tool.kind === 'block') {
      const isActive = active[tool.block];
      exec('formatBlock', isActive ? 'p' : tool.block);
    } else if (tool.kind === 'clear') {
      exec('removeFormat');
      exec('formatBlock', 'p');
    }
    sync();
    refreshActive();
  };

  const openLink = () => {
    const sel = window.getSelection();
    savedRange.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    setLinkUrl('');
    setLinkOpen(true);
  };

  const applyLink = () => {
    const url = linkUrl.trim();
    setLinkOpen(false);
    if (!url) return;
    focusEditor();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
    const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    exec('createLink', href);
    sync();
  };

  // Roving tabindex within the toolbar (UI-A11Y-073).
  const onToolbarKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const last = FOCUSABLE.length - 1;
    let next = activeBtn;
    if (e.key === 'ArrowRight') next = activeBtn >= last ? 0 : activeBtn + 1;
    else if (e.key === 'ArrowLeft') next = activeBtn <= 0 ? last : activeBtn - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else return;
    e.preventDefault();
    setActiveBtn(next);
    btnRefs.current[next]?.focus();
  };

  const isPressed = (tool: Cmd): boolean | undefined => {
    if (tool.kind === 'inline') return active[tool.cmd] ?? false;
    if (tool.kind === 'list') return active[tool.cmd] ?? false;
    if (tool.kind === 'block') return active[tool.block] ?? false;
    return undefined;
  };

  const currentBlockLabel = BLOCK_OPTIONS.find((o) => active[o.match])?.label ?? 'Text';

  const iconBtnCls = (pressed?: boolean) =>
    cn(
      'flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      pressed && 'bg-highlight/60 text-highlight-foreground',
    );

  const BlockDropdown = ({ compact = false }: { compact?: boolean }) => (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={blockMenuOpen}
        aria-label="Turn into"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setBlockMenuOpen((o) => !o)}
        className="flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Type className="size-3.5" aria-hidden="true" />
        {!compact && <span className="min-w-[3.5rem] text-left">{currentBlockLabel}</span>}
        <ChevronDown className="size-3" aria-hidden="true" />
      </button>
      {blockMenuOpen && (
        <ul
          role="menu"
          aria-label="Turn into"
          className="absolute left-0 top-full z-40 mt-1 w-44 rounded-xl border border-border bg-card py-1 shadow-float"
        >
          {BLOCK_OPTIONS.map((o) => {
            const Icon = o.icon;
            const on = active[o.match];
            return (
              <li key={o.value} role="none">
                <button
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyBlock(o)}
                  className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-accent"
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1">{o.label}</span>
                  {on && <Check className="size-3.5 text-primary" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  let focusIdx = -1;

  return (
    <div
      ref={rootRef}
      className={cn('relative rounded-2xl border border-input bg-card', className)}
    >
      {/* Floating selection ("bubble") toolbar */}
      {bubble && (
        <div
          role="toolbar"
          aria-label="Selection formatting"
          onMouseDown={(e) => e.preventDefault()}
          style={{ top: bubble.top, left: bubble.left }}
          className="absolute z-30 flex items-center gap-0.5 rounded-xl border border-border bg-card p-1 shadow-float"
        >
          <BlockDropdown compact />
          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
          <button
            type="button"
            aria-label="Bold"
            aria-pressed={active.bold ?? false}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyInline('bold')}
            className={iconBtnCls(active.bold)}
          >
            <Bold className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Italic"
            aria-pressed={active.italic ?? false}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyInline('italic')}
            className={iconBtnCls(active.italic)}
          >
            <Italic className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Underline"
            aria-pressed={active.underline ?? false}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyInline('underline')}
            className={iconBtnCls(active.underline)}
          >
            <Underline className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Strikethrough"
            aria-pressed={active.strikeThrough ?? false}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyInline('strikeThrough')}
            className={iconBtnCls(active.strikeThrough)}
          >
            <Strikethrough className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Insert link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={openLink}
            className={iconBtnCls()}
          >
            <Link2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        role="toolbar"
        aria-label="Formatting"
        aria-controls={editorId}
        onKeyDown={onToolbarKey}
        className="flex flex-wrap items-center gap-0.5 border-b border-border px-2 py-1.5"
      >
        {TOOLS.map((tool, i) => {
          if (tool.kind === 'sep') {
            return <span key={`sep-${i}`} aria-hidden="true" className="mx-1 h-5 w-px bg-border" />;
          }
          focusIdx += 1;
          const idx = focusIdx;
          const Icon = tool.icon;
          const pressed = isPressed(tool);
          return (
            <button
              key={tool.label}
              ref={(el) => {
                btnRefs.current[idx] = el;
              }}
              type="button"
              aria-label={
                'shortcut' in tool && tool.shortcut
                  ? `${tool.label} (${tool.shortcut})`
                  : tool.label
              }
              aria-pressed={pressed}
              tabIndex={idx === activeBtn ? 0 : -1}
              onFocus={() => setActiveBtn(idx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => (tool.kind === 'link' ? openLink() : run(tool))}
              className={iconBtnCls(pressed)}
            >
              <Icon className="size-4" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {linkOpen && (
        <div className="flex items-center gap-2 border-b border-border bg-secondary/40 px-2 py-1.5">
          <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <label htmlFor={`${editorId}-link`} className="sr-only">
            Link URL
          </label>
          <input
            id={`${editorId}-link`}
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setLinkOpen(false);
                focusEditor();
              }
            }}
            placeholder="https://example.com"
            autoFocus
            className="h-8 flex-1 rounded-lg border border-input bg-card px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="button"
            onClick={applyLink}
            className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Apply
          </button>
        </div>
      )}

      <div
        id={editorId}
        ref={editorRef}
        role="textbox"
        aria-label={ariaLabel}
        aria-multiline="true"
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={sync}
        onKeyUp={refreshActive}
        onMouseUp={refreshActive}
        style={{ minHeight }}
        className="prose-email max-w-none px-3.5 py-3 text-sm leading-relaxed outline-none scrollbar-soft [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:rounded-lg [&_pre]:bg-secondary [&_pre]:p-2 [&_pre]:font-mono [&_pre]:text-[13px] [&_ul]:list-disc [&_ul]:pl-5 empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
      />
      <input type="hidden" name={name} value={html} />
    </div>
  );
}
