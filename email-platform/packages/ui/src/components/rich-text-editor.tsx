'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ChangeEvent as ReactChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { cn } from '../lib/utils';
import { optimizeImageFile } from '../lib/optimize-image';
import { resizeKeepingAspect } from '../lib/image-resize';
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
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Indent,
  Outdent,
  Subscript,
  Superscript,
  Minus,
  Table as TableIcon,
  Baseline,
  Highlighter,
  ImagePlus,
  Upload,
} from 'lucide-react';

/**
 * Accessible rich-text editor (Doc-2 UI-COMP-002): a contentEditable surface with a keyboard-operable
 * formatting toolbar (role="toolbar" + roving tabindex, no focus trap) AND a Notion-style floating
 * "bubble" toolbar that appears above a text selection. The HTML value is mirrored into a hidden input
 * so a normal <form> submit carries the body. Only sanitizer-safe structural formatting is offered
 * (bold/italic/underline/strike, headings, lists, quote, code, link), so what you format is exactly
 * what survives rendering — no silently-dropped styles.
 *
 * Shared across webmail (compose/reply/signatures) and admin (org signature template). The device
 * image-upload button is opt-in via `imageUploadUrl`: when omitted, only the insert-image-by-URL
 * control is shown, so a host without an upload endpoint gets no dead button.
 */

type Cmd =
  | { kind: 'inline'; cmd: string; label: string; icon: typeof Bold; shortcut?: string }
  | { kind: 'block'; block: string; label: string; icon: typeof Heading1 }
  | { kind: 'list'; cmd: string; label: string; icon: typeof List }
  /** A plain execCommand button whose pressed-state we track by queryCommandState. */
  | { kind: 'exec'; cmd: string; label: string; icon: typeof AlignLeft; stateful?: boolean }
  | { kind: 'table'; label: string; icon: typeof TableIcon }
  | { kind: 'link'; label: string; icon: typeof Link2 }
  | { kind: 'image'; label: string; icon: typeof ImagePlus }
  | { kind: 'upload'; label: string; icon: typeof Upload }
  | { kind: 'clear'; label: string; icon: typeof RemoveFormatting }
  | { kind: 'sep' };

/**
 * The toolbar layout. The "upload" entry is only included when the host wired an upload endpoint
 * (see `buildTools`), so without one the button is absent entirely rather than shown-but-broken.
 */
function buildTools(withUpload: boolean): Cmd[] {
  return [
    { kind: 'inline', cmd: 'bold', label: 'Bold', icon: Bold, shortcut: '⌘B' },
    { kind: 'inline', cmd: 'italic', label: 'Italic', icon: Italic, shortcut: '⌘I' },
    { kind: 'inline', cmd: 'underline', label: 'Underline', icon: Underline, shortcut: '⌘U' },
    { kind: 'inline', cmd: 'strikeThrough', label: 'Strikethrough', icon: Strikethrough },
    { kind: 'exec', cmd: 'subscript', label: 'Subscript', icon: Subscript, stateful: true },
    { kind: 'exec', cmd: 'superscript', label: 'Superscript', icon: Superscript, stateful: true },
    { kind: 'sep' },
    { kind: 'block', block: 'h1', label: 'Heading 1', icon: Heading1 },
    { kind: 'block', block: 'h2', label: 'Heading 2', icon: Heading2 },
    { kind: 'block', block: 'h3', label: 'Heading 3', icon: Heading3 },
    { kind: 'sep' },
    { kind: 'exec', cmd: 'justifyLeft', label: 'Align left', icon: AlignLeft, stateful: true },
    { kind: 'exec', cmd: 'justifyCenter', label: 'Align center', icon: AlignCenter, stateful: true },
    { kind: 'exec', cmd: 'justifyRight', label: 'Align right', icon: AlignRight, stateful: true },
    { kind: 'exec', cmd: 'justifyFull', label: 'Justify', icon: AlignJustify, stateful: true },
    { kind: 'sep' },
    { kind: 'list', cmd: 'insertUnorderedList', label: 'Bulleted list', icon: List },
    { kind: 'list', cmd: 'insertOrderedList', label: 'Numbered list', icon: ListOrdered },
    { kind: 'exec', cmd: 'indent', label: 'Indent', icon: Indent },
    { kind: 'exec', cmd: 'outdent', label: 'Outdent', icon: Outdent },
    { kind: 'block', block: 'blockquote', label: 'Quote', icon: Quote },
    { kind: 'block', block: 'pre', label: 'Code block', icon: Code2 },
    { kind: 'sep' },
    { kind: 'link', label: 'Insert link', icon: Link2 },
    { kind: 'image', label: 'Insert image', icon: ImagePlus },
    ...(withUpload ? [{ kind: 'upload', label: 'Upload image', icon: Upload } as Cmd] : []),
    { kind: 'table', label: 'Insert table', icon: TableIcon },
    { kind: 'exec', cmd: 'insertHorizontalRule', label: 'Horizontal rule', icon: Minus },
    { kind: 'clear', label: 'Clear formatting', icon: RemoveFormatting },
  ];
}

/** State-tracked exec commands, so the toolbar can show them as pressed (align + sub/sup). */
const STATEFUL_EXEC = buildTools(false).flatMap((t) =>
  t.kind === 'exec' && t.stateful ? [t.cmd] : [],
);

/** Web-safe font families the picker offers — MUST stay a subset of the sanitizer allowlist. */
const FONT_FAMILIES: { label: string; value: string }[] = [
  { label: 'Default', value: '' },
  { label: 'Arial', value: 'Arial' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Verdana', value: 'Verdana' },
  { label: 'Tahoma', value: 'Tahoma' },
  { label: 'Trebuchet MS', value: 'Trebuchet MS' },
  { label: 'Courier New', value: 'Courier New' },
];

/** Font-size presets mapped to px values — MUST stay within the sanitizer's px range/keywords. */
const FONT_SIZES: { label: string; value: string }[] = [
  { label: 'Size', value: '' },
  { label: 'Small', value: '12px' },
  { label: 'Normal', value: '16px' },
  { label: 'Large', value: '22px' },
  { label: 'Huge', value: '30px' },
];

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
  imageUploadUrl,
}: {
  name: string;
  ariaLabel?: string;
  placeholder?: string;
  minHeight?: string;
  initialHtml?: string;
  className?: string;
  /**
   * Endpoint the "Upload image" button POSTs the chosen file to (expects a `{ url }` JSON reply).
   * When omitted, the device-upload button is hidden entirely; the insert-image-by-URL control stays.
   */
  imageUploadUrl?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const savedRange = useRef<Range | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleRef = useRef<HTMLButtonElement>(null);
  // Live drag origin for the resize handle (pointer start + the image's rendered size at grab time).
  const dragState = useRef<{ startX: number; startW: number; startH: number } | null>(null);
  const editorId = useId();
  const [html, setHtml] = useState('');
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [activeBtn, setActiveBtn] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [imageOpen, setImageOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [bubble, setBubble] = useState<{ top: number; left: number } | null>(null);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [tableRows, setTableRows] = useState(2);
  const [tableCols, setTableCols] = useState(2);
  // The <img> currently selected for in-editor resize, plus the overlay box that draws its outline +
  // drag handle. `null` hides the overlay entirely (selection moved off the image, blur, scroll, …).
  const selectedImg = useRef<HTMLImageElement | null>(null);
  const [imgBox, setImgBox] = useState<{ top: number; left: number; width: number; height: number } | null>(
    null,
  );

  const uploadEnabled = Boolean(imageUploadUrl);
  const tools = buildTools(uploadEnabled);
  const focusable = tools.filter((t) => t.kind !== 'sep');

  const sync = useCallback(() => {
    setHtml(editorRef.current?.innerHTML ?? '');
  }, []);

  // Draw (or refresh) the resize overlay over `selectedImg` using its rect relative to the root. A
  // null image (or one detached from the editor) clears the overlay.
  const positionOverlay = useCallback(() => {
    const root = rootRef.current;
    const img = selectedImg.current;
    if (!root || !img || !editorRef.current?.contains(img)) {
      setImgBox(null);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const rect = img.getBoundingClientRect();
    setImgBox({
      top: rect.top - rootRect.top,
      left: rect.left - rootRect.left,
      width: rect.width,
      height: rect.height,
    });
  }, []);

  const clearImageSelection = useCallback(() => {
    selectedImg.current = null;
    setImgBox(null);
  }, []);

  const selectImage = useCallback(
    (img: HTMLImageElement) => {
      selectedImg.current = img;
      positionOverlay();
    },
    [positionOverlay],
  );

  // The maximum width an image may take: the editor content box (clientWidth minus horizontal padding).
  const editorContentWidth = useCallback(() => {
    const el = editorRef.current;
    if (!el) return 9999;
    const style = window.getComputedStyle(el);
    const pad = parseFloat(style.paddingLeft || '0') + parseFloat(style.paddingRight || '0');
    return Math.max(32, Math.round(el.clientWidth - pad));
  }, []);

  // Apply a new size to the selected image via the width/height HTML ATTRIBUTES (bare integers — the
  // only sizing form the sanitiser keeps on <img>). style.maxWidth stays '100%'. Returns the applied
  // size so this can be unit-tested as a seam without simulating raw pointer physics.
  const resizeSelectedImage = useCallback(
    (dx: number, startW: number, startH: number) => {
      const img = selectedImg.current;
      if (!img) return null;
      const { width, height } = resizeKeepingAspect({
        startW,
        startH,
        dx,
        minW: 32,
        maxW: editorContentWidth(),
      });
      img.setAttribute('width', String(width));
      img.setAttribute('height', String(height));
      img.style.maxWidth = '100%';
      positionOverlay();
      return { width, height };
    },
    [editorContentWidth, positionOverlay],
  );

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
      for (const cmd of STATEFUL_EXEC) {
        try {
          next[cmd] = document.queryCommandState(cmd);
        } catch {
          next[cmd] = false;
        }
      }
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
      // If a non-collapsed text selection lands anywhere other than the selected image, drop the
      // resize overlay so it never lingers over the wrong place.
      const sel = window.getSelection();
      const img = selectedImg.current;
      if (img && sel && !sel.isCollapsed && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        if (!range.intersectsNode?.(img)) {
          clearImageSelection();
        }
      }
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, [refreshActive, updateBubble, clearImageSelection]);

  // Keep the resize overlay glued to its image as the editor scrolls or the window resizes; hide it
  // when the editor content changes structurally. Scroll is captured so inner-editor scroll counts.
  useEffect(() => {
    const editor = editorRef.current;
    const reposition = () => {
      if (selectedImg.current) positionOverlay();
    };
    window.addEventListener('resize', reposition);
    editor?.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      editor?.removeEventListener('scroll', reposition, true);
    };
  }, [positionOverlay]);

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
    else if (tool.kind === 'exec') exec(tool.cmd);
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

  // Font family / size: applied through execCommand so the change tracks the current selection.
  const applyFontName = (family: string) => {
    if (!family) return;
    focusEditor();
    exec('fontName', family);
    sync();
  };

  const applyFontSize = (px: string) => {
    if (!px) return;
    focusEditor();
    // execCommand('fontSize') only takes 1–7; wrap the selection in a span carrying an exact px size
    // (which the sanitizer allows) so Small/Normal/Large/Huge map to real, safe sizes.
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      if (editorRef.current?.contains(range.commonAncestorContainer)) {
        const span = document.createElement('span');
        span.style.fontSize = px;
        try {
          span.appendChild(range.extractContents());
          range.insertNode(span);
          sel.removeAllRanges();
          const after = document.createRange();
          after.selectNodeContents(span);
          sel.addRange(after);
        } catch {
          /* selection spanned non-text boundaries — leave the content untouched */
        }
      }
    }
    sync();
    refreshActive();
  };

  // Text / highlight colour. hiliteColor is the standard; backColor is the WebKit fallback.
  const applyForeColor = (color: string) => {
    focusEditor();
    exec('foreColor', color);
    sync();
  };

  const applyHiliteColor = (color: string) => {
    focusEditor();
    try {
      if (!document.execCommand('hiliteColor', false, color)) {
        document.execCommand('backColor', false, color);
      }
    } catch {
      exec('backColor', color);
    }
    sync();
  };

  // Insert an R×C table at the caret via manual DOM range insertion (emits table/tbody/tr/td, all
  // sanitizer-allowed). A trailing paragraph keeps the caret escapable below the table.
  const insertTable = (rows: number, cols: number) => {
    focusEditor();
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (!editorRef.current?.contains(range.commonAncestorContainer)) return;
    const table = document.createElement('table');
    const tbody = document.createElement('tbody');
    for (let r = 0; r < rows; r += 1) {
      const tr = document.createElement('tr');
      for (let c = 0; c < cols; c += 1) {
        const td = document.createElement('td');
        td.appendChild(document.createElement('br'));
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    const trailer = document.createElement('p');
    trailer.appendChild(document.createElement('br'));
    range.deleteContents();
    range.insertNode(trailer);
    range.insertNode(table);
    setTableOpen(false);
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

  const openImage = () => {
    const sel = window.getSelection();
    savedRange.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    setImageUrl('');
    setImageAlt('');
    setImageOpen(true);
  };

  // Shared image-insert DOM logic: drop an <img> at the caret (or append when there's no live
  // selection inside the editor), restoring the range saved when the toolbar action started.
  const insertImageElement = (src: string, alt: string) => {
    focusEditor();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
    const img = document.createElement('img');
    img.src = src;
    img.alt = alt;
    img.style.maxWidth = '100%';
    if (
      sel &&
      sel.rangeCount &&
      editorRef.current?.contains(sel.getRangeAt(0).commonAncestorContainer)
    ) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(img);
      range.setStartAfter(img);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      // No live selection inside the editor — append to the end.
      editorRef.current?.appendChild(img);
    }
    sync();
  };

  // Insert an image by URL. Only https URLs are accepted here — the same policy the sanitizer enforces
  // on render — so what you insert is exactly what survives. The alt text keeps the image accessible.
  const applyImage = () => {
    const raw = imageUrl.trim();
    setImageOpen(false);
    if (!raw) return;
    const src = /^https:\/\//i.test(raw) ? raw : `https://${raw.replace(/^https?:\/\//i, '')}`;
    insertImageElement(src, imageAlt.trim());
  };

  // Upload an image from the device: POST the file to `imageUploadUrl`, then insert the returned
  // relative URL (which the sanitizer allows) at the caret. Size/type rejects surface inline.
  const uploadImageFile = async (file: File) => {
    if (!imageUploadUrl) return;
    const sel = window.getSelection();
    savedRange.current =
      sel &&
      sel.rangeCount &&
      editorRef.current?.contains(sel.getRangeAt(0).commonAncestorContainer)
        ? sel.getRangeAt(0).cloneRange()
        : null;
    setUploadError(null);
    setUploading(true);
    try {
      // Downscale/re-encode large rasters in the browser before upload. Falls back to the original
      // file for GIFs, unknown types, or engines without canvas (e.g. jsdom) — so the byte we POST
      // always stays within the upload route's allowlist and size cap.
      const optimised = await optimizeImageFile(file);
      const body = new FormData();
      body.append('file', optimised, file.name);
      const res = await fetch(imageUploadUrl, { method: 'POST', body });
      if (!res.ok) {
        const message = await res
          .json()
          .then((j: { error?: string }) => j.error)
          .catch(() => null);
        setUploadError(message || 'Upload failed. Please try again.');
        return;
      }
      const { url } = (await res.json()) as { url: string };
      insertImageElement(url, '');
    } catch {
      setUploadError('Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  // Open the OS file picker (reset value first so re-picking the same file still fires change).
  const openUpload = () => {
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const onFileChange = (e: ReactChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void uploadImageFile(file);
  };

  // Clicking an <img> inside the editor selects it for resize (shows the overlay + handle); clicking
  // anywhere else clears the selection. Runs after the default caret placement so the rect is settled.
  const onEditorMouseUp = () => {
    refreshActive();
    const sel = window.getSelection();
    const node = sel?.focusNode;
    // A collapsed caret immediately before/after an <img> reports it via the anchor offset's child.
    const target =
      node && node.nodeType === Node.ELEMENT_NODE
        ? ((node as Element).childNodes[sel?.focusOffset ?? 0] as Node | undefined)
        : undefined;
    if (target instanceof HTMLImageElement) selectImage(target);
  };

  // Direct image click (fires before selectionchange settles) — the most reliable trigger.
  const onEditorClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLImageElement && editorRef.current?.contains(el)) {
      selectImage(el);
    } else if (el !== handleRef.current) {
      clearImageSelection();
    }
  };

  const onEditorInput = () => {
    sync();
    // Structural edits invalidate the cached rect; recompute or drop the overlay.
    if (selectedImg.current) positionOverlay();
  };

  const onEditorBlur = (e: ReactFocusEvent<HTMLDivElement>) => {
    // Keep the overlay while focus moves to its own handle; otherwise hide it.
    if (e.relatedTarget !== handleRef.current) clearImageSelection();
  };

  // --- Resize handle drag (pointer) -------------------------------------------------------------
  const onHandlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const img = selectedImg.current;
    if (!img) return;
    e.preventDefault();
    const rect = img.getBoundingClientRect();
    dragState.current = { startX: e.clientX, startW: rect.width, startH: rect.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onHandlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragState.current;
    if (!drag) return;
    resizeSelectedImage(e.clientX - drag.startX, drag.startW, drag.startH);
  };

  const onHandlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragState.current) return;
    dragState.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* capture may have already been released */
    }
    sync();
  };

  // Keyboard affordance: ArrowLeft/Right shrink/grow the image by ~10px, preserving aspect ratio.
  const onHandleKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const img = selectedImg.current;
    if (!img) return;
    const step = e.key === 'ArrowRight' ? 10 : e.key === 'ArrowLeft' ? -10 : 0;
    if (!step) return;
    e.preventDefault();
    const rect = img.getBoundingClientRect();
    resizeSelectedImage(step, rect.width, rect.height);
    sync();
  };

  // Roving tabindex within the toolbar (UI-A11Y-073).
  const onToolbarKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const last = focusable.length - 1;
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
    if (tool.kind === 'exec') return tool.stateful ? (active[tool.cmd] ?? false) : undefined;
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
      className={cn(
        'relative flex h-full flex-col rounded-2xl border border-input bg-card',
        className,
      )}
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
        {/* Font family + size (native selects — outside the roving set but keyboard-operable). */}
        <label className="sr-only" htmlFor={`${editorId}-font`}>
          Font family
        </label>
        <select
          id={`${editorId}-font`}
          aria-label="Font family"
          defaultValue=""
          onMouseDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            applyFontName(e.target.value);
            e.currentTarget.value = '';
          }}
          className="h-8 rounded-lg border border-transparent bg-transparent px-1.5 text-[13px] text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f.label} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor={`${editorId}-size`}>
          Font size
        </label>
        <select
          id={`${editorId}-size`}
          aria-label="Font size"
          defaultValue=""
          onChange={(e) => {
            applyFontSize(e.target.value);
            e.currentTarget.value = '';
          }}
          className="h-8 rounded-lg border border-transparent bg-transparent px-1.5 text-[13px] text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {FONT_SIZES.map((f) => (
            <option key={f.label} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>

        {/* Text + highlight colour (native colour inputs styled as icon buttons). */}
        <label
          className={cn(iconBtnCls(), 'relative cursor-pointer')}
          title="Text color"
          aria-label="Text color"
        >
          <Baseline className="size-4" aria-hidden="true" />
          <input
            type="color"
            aria-label="Text color"
            onChange={(e) => applyForeColor(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
        <label
          className={cn(iconBtnCls(), 'relative cursor-pointer')}
          title="Highlight color"
          aria-label="Highlight color"
        >
          <Highlighter className="size-4" aria-hidden="true" />
          <input
            type="color"
            aria-label="Highlight color"
            defaultValue="#ffff00"
            onChange={(e) => applyHiliteColor(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>

        <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />

        {tools.map((tool, i) => {
          if (tool.kind === 'sep') {
            return <span key={`sep-${i}`} aria-hidden="true" className="mx-1 h-5 w-px bg-border" />;
          }
          focusIdx += 1;
          const idx = focusIdx;
          const Icon = tool.icon;
          const pressed = isPressed(tool);
          const onClick = () => {
            if (tool.kind === 'link') return openLink();
            if (tool.kind === 'image') return openImage();
            if (tool.kind === 'upload') return openUpload();
            if (tool.kind === 'table') return setTableOpen((o) => !o);
            return run(tool);
          };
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
              {...(tool.kind === 'table' ? { 'aria-expanded': tableOpen } : {})}
              {...(tool.kind === 'image' ? { 'aria-expanded': imageOpen } : {})}
              tabIndex={idx === activeBtn ? 0 : -1}
              onFocus={() => setActiveBtn(idx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onClick}
              className={iconBtnCls(pressed)}
            >
              <Icon className="size-4" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {/* Hidden file input driving the "Upload image" toolbar button (device image upload). */}
      {uploadEnabled && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          aria-hidden="true"
          tabIndex={-1}
          className="hidden"
          onChange={onFileChange}
        />
      )}

      {(uploading || uploadError) && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs',
            uploadError
              ? 'bg-destructive/10 text-destructive'
              : 'bg-secondary/40 text-muted-foreground',
          )}
        >
          {uploading ? (
            <>
              <Upload className="size-3.5 animate-pulse" aria-hidden="true" />
              <span>Uploading image…</span>
            </>
          ) : (
            <span>{uploadError}</span>
          )}
        </div>
      )}

      {tableOpen && (
        <div className="flex items-center gap-2 border-b border-border bg-secondary/40 px-3 py-1.5">
          <TableIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <label htmlFor={`${editorId}-rows`} className="text-xs text-muted-foreground">
            Rows
          </label>
          <input
            id={`${editorId}-rows`}
            type="number"
            min={1}
            max={20}
            value={tableRows}
            onChange={(e) => setTableRows(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
            className="h-8 w-14 rounded-lg border border-input bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <label htmlFor={`${editorId}-cols`} className="text-xs text-muted-foreground">
            Columns
          </label>
          <input
            id={`${editorId}-cols`}
            type="number"
            min={1}
            max={10}
            value={tableCols}
            onChange={(e) => setTableCols(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
            className="h-8 w-14 rounded-lg border border-input bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertTable(tableRows, tableCols)}
            className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Insert
          </button>
        </div>
      )}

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

      {imageOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-secondary/40 px-2 py-1.5">
          <ImagePlus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <label htmlFor={`${editorId}-image-url`} className="sr-only">
            Image URL
          </label>
          <input
            id={`${editorId}-image-url`}
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyImage();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setImageOpen(false);
                focusEditor();
              }
            }}
            placeholder="https://example.com/image.png"
            autoFocus
            className="h-8 min-w-[12rem] flex-1 rounded-lg border border-input bg-card px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <label htmlFor={`${editorId}-image-alt`} className="sr-only">
            Image description (alt text)
          </label>
          <input
            id={`${editorId}-image-alt`}
            value={imageAlt}
            onChange={(e) => setImageAlt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyImage();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setImageOpen(false);
                focusEditor();
              }
            }}
            placeholder="Alt text"
            className="h-8 w-32 rounded-lg border border-input bg-card px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="button"
            onClick={applyImage}
            className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Insert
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
        onInput={onEditorInput}
        onKeyUp={refreshActive}
        onMouseUp={onEditorMouseUp}
        onClick={onEditorClick}
        onBlur={onEditorBlur}
        style={{ minHeight }}
        className="prose-email max-w-none flex-1 overflow-auto px-3.5 py-3 text-sm leading-relaxed outline-none scrollbar-soft [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-semibold [&_hr]:my-3 [&_hr]:border-border [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:rounded-lg [&_pre]:bg-secondary [&_pre]:p-2 [&_pre]:font-mono [&_pre]:text-[13px] [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-border [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc [&_ul]:pl-5 empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
      />

      {/* Resize overlay for a selected inline image: a selection outline + a bottom-right drag handle.
          The handle is keyboard-focusable (ArrowLeft/Right resize) but is NOT part of the toolbar's
          roving-tabindex set, so it never steals the toolbar's arrow-key navigation. */}
      {imgBox && (
        <div
          style={{ top: imgBox.top, left: imgBox.left, width: imgBox.width, height: imgBox.height }}
          className="pointer-events-none absolute z-20 rounded-sm ring-2 ring-ring ring-offset-0"
        >
          <button
            ref={handleRef}
            type="button"
            aria-label="Resize image"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onKeyDown={onHandleKeyDown}
            className="pointer-events-auto absolute -bottom-1.5 -right-1.5 size-3 cursor-nwse-resize rounded-sm border border-background bg-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
          />
        </div>
      )}
      <input type="hidden" name={name} value={html} />
    </div>
  );
}
