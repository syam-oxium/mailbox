import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import {
  flattenBlocks,
  isVariableRun,
  paginate,
  runsToPlainText,
  type Block,
  type FieldBlock,
  type Run,
  type SectionBlock,
  type TableCell,
} from '../../domain/blocks';
import { substituteRuns } from '../../domain/variables';
import { DEFAULT_THEME, type DocumentTheme, type ThemeFontFamily } from '../../domain/theme';
import type { PdfRenderer, RenderInput } from '../../ports/outbound/repositories';

// A4 portrait, points.
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 56;
const CONTENT_W = PAGE_W - MARGIN * 2;
const INK = rgb(0.12, 0.14, 0.18);
const MUTED = rgb(0.42, 0.45, 0.5);
const RULE = rgb(0.84, 0.86, 0.89);
const LINE_FACTOR = 1.4;

/** Strict hex → rgb, or null when the value isn't a 6-digit hex colour. */
function hexColorOrNull(hex: string): ReturnType<typeof rgb> | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function hexColor(hex: string): ReturnType<typeof rgb> {
  return hexColorOrNull(hex) ?? MUTED;
}

/** Common typographic characters mapped to ASCII before the WinAnsi filter. */
const TYPOGRAPHIC: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  ' ': ' ',
};

/**
 * The standard 14 fonts (WinAnsi) cannot encode code points outside Latin-1 — drawText would THROW
 * mid-render on Devanagari/CJK party names, emoji, or a typed ₹ (same crash class fixed in the
 * documents service's stamper). Replace anything unencodable with '?'; a Unicode-embedded font is
 * phase 2.
 */
function winAnsiSafe(text: string): string {
  let out = '';
  for (const ch of text) {
    const mapped = TYPOGRAPHIC[ch] ?? ch;
    const cp = mapped.codePointAt(0) ?? 0;
    if (cp === 0xfe0e || cp === 0xfe0f) continue; // emoji variation selectors: drop, don't '?'
    // Astral code points (emoji, CJK extensions) iterate as length-2 strings — replace them too.
    out += cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || cp > 0xff ? '?' : mapped;
  }
  return out;
}

/** Hard-break a single token wider than the strip into chunks that fit (email addresses, URLs). */
function breakWord(word: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const chunks: string[] = [];
  let chunk = '';
  for (const ch of word) {
    const candidate = chunk + ch;
    if (chunk && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      chunks.push(chunk);
      chunk = ch;
    } else {
      chunk = candidate;
    }
  }
  if (chunk) chunks.push(chunk);
  return chunks.length > 0 ? chunks : [word];
}

/** Greedy word-wrap honouring explicit newlines; returns WinAnsi-safe display lines. */
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const rawParagraph of text.split('\n')) {
    // Sanitize AFTER the newline split (winAnsiSafe would turn '\n' itself into '?').
    const paragraph = winAnsiSafe(rawParagraph);
    // Words wider than the strip (long emails/URLs in narrow section columns) are hard-broken —
    // otherwise they'd draw across the neighbouring column or past the section border.
    const words = paragraph
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((w) =>
        font.widthOfTextAtSize(w, size) > maxWidth ? breakWord(w, font, size, maxWidth) : [w],
      );
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        out.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) out.push(line);
  }
  return out.length > 0 ? out : [''];
}

/** One line, ellipsized to fit `maxWidth` (labels drawn without wrapping). */
function fitText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const safe = winAnsiSafe(text);
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;
  let out = safe;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > maxWidth)
    out = out.slice(0, -1);
  return `${out}...`;
}

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
  oblique: PDFFont;
  boldOblique: PDFFont;
}

const FONT_NAMES: Record<
  ThemeFontFamily,
  {
    regular: StandardFonts;
    bold: StandardFonts;
    oblique: StandardFonts;
    boldOblique: StandardFonts;
  }
> = {
  helvetica: {
    regular: StandardFonts.Helvetica,
    bold: StandardFonts.HelveticaBold,
    oblique: StandardFonts.HelveticaOblique,
    boldOblique: StandardFonts.HelveticaBoldOblique,
  },
  times: {
    regular: StandardFonts.TimesRoman,
    bold: StandardFonts.TimesRomanBold,
    oblique: StandardFonts.TimesRomanItalic,
    boldOblique: StandardFonts.TimesRomanBoldItalic,
  },
  courier: {
    regular: StandardFonts.Courier,
    bold: StandardFonts.CourierBold,
    oblique: StandardFonts.CourierOblique,
    boldOblique: StandardFonts.CourierBoldOblique,
  },
};

// ── Rich (styled-run) line layout — shared by MEASURE and DRAW so they can't desync ──

interface StyledWord {
  text: string;
  font: PDFFont;
  width: number;
  underline: boolean;
}

interface RichLine {
  words: StyledWord[];
}

function fontForMarks(fonts: Fonts, bold: boolean, italic: boolean): PDFFont {
  if (bold && italic) return fonts.boldOblique;
  if (bold) return fonts.bold;
  if (italic) return fonts.oblique;
  return fonts.regular;
}

/**
 * Word-wrap a run list at `size` into lines of styled words. Variables must already be
 * substituted (a variable run measures/draws as plain text here as a safety net).
 */
function layoutRuns(runs: Run[], fonts: Fonts, size: number, maxWidth: number): RichLine[] {
  interface Token {
    text: string;
    font: PDFFont;
    underline: boolean;
    newlineBefore: boolean;
  }
  const tokens: Token[] = [];
  for (const run of runs) {
    const text = isVariableRun(run) ? `[${run.variable}]` : run.text;
    const font = isVariableRun(run)
      ? fonts.regular
      : fontForMarks(fonts, run.bold === true, run.italic === true);
    const underline = !isVariableRun(run) && run.underline === true;
    const paragraphs = text.split('\n');
    paragraphs.forEach((paragraph, p) => {
      const words = winAnsiSafe(paragraph)
        .split(/\s+/)
        .filter(Boolean)
        .flatMap((w) =>
          font.widthOfTextAtSize(w, size) > maxWidth ? breakWord(w, font, size, maxWidth) : [w],
        );
      words.forEach((w, i) =>
        tokens.push({ text: w, font, underline, newlineBefore: p > 0 && i === 0 }),
      );
      // A newline inside a run with no following word still forces a break.
      if (p > 0 && words.length === 0)
        tokens.push({ text: '', font, underline, newlineBefore: true });
    });
  }
  if (tokens.length === 0) return [{ words: [] }];

  const spaceW = fonts.regular.widthOfTextAtSize(' ', size);
  const lines: RichLine[] = [{ words: [] }];
  let lineWidth = 0;
  for (const token of tokens) {
    const width = token.font.widthOfTextAtSize(token.text, size);
    const current = lines[lines.length - 1]!;
    const needed = current.words.length > 0 ? spaceW + width : width;
    if (token.newlineBefore || (current.words.length > 0 && lineWidth + needed > maxWidth)) {
      lines.push({
        words: token.text
          ? [{ text: token.text, font: token.font, width, underline: token.underline }]
          : [],
      });
      lineWidth = width;
    } else {
      if (token.text)
        current.words.push({
          text: token.text,
          font: token.font,
          width,
          underline: token.underline,
        });
      lineWidth += needed;
    }
  }
  return lines;
}

function richLineCount(runs: Run[], fonts: Fonts, size: number, maxWidth: number): number {
  return layoutRuns(runs, fonts, size, maxWidth).length;
}

// ── Embedded images (pre-pass keeps measure/draw synchronous) ─────────────────

interface EmbeddedImage {
  image: PDFImage;
  /** width / height. */
  ratio: number;
}

type ImageMap = Map<string, EmbeddedImage>;

const DATA_URL = /^data:image\/(png|jpe?g);base64,(.+)$/s;

/**
 * Decode and embed every data-URL PNG/JPEG once, keyed by block id. Unsupported or malformed
 * sources are skipped — those blocks degrade to the `[image]` placeholder rather than failing
 * the whole render.
 */
async function embedImages(doc: PDFDocument, content: Block[]): Promise<ImageMap> {
  const map: ImageMap = new Map();
  for (const block of flattenBlocks(content)) {
    if (block.type !== 'image') continue;
    const m = DATA_URL.exec(block.src);
    if (!m) continue;
    try {
      const bytes = Uint8Array.from(Buffer.from(m[2]!, 'base64'));
      const image = m[1] === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      map.set(block.id, { image, ratio: image.width / image.height });
    } catch {
      // Corrupt payload → placeholder; never abort the render for one bad image.
    }
  }
  return map;
}

/** Drawn image size at strip width `w` (mirrored by measure): fraction of width, page-capped. */
function imageDims(
  embedded: EmbeddedImage,
  widthFraction: number,
  w: number,
): { w: number; h: number } {
  const maxH = PAGE_H - MARGIN * 2 - 20;
  let drawW = Math.max(20, Math.min(1, widthFraction) * w);
  let drawH = drawW / embedded.ratio;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * embedded.ratio;
  }
  return { w: drawW, h: drawH };
}

/**
 * Flowing single-column layout with automatic pagination. Section columns render through the same
 * drawing methods inside a `renderRegion` — a fixed x/width strip where pagination is disabled
 * (the section pre-measures itself to fit the page before drawing).
 */
class Layout {
  page: PDFPage;
  private y: number;
  private region: { x: number; width: number } | null = null;

  constructor(
    private readonly doc: PDFDocument,
    readonly fonts: Fonts,
    readonly theme: DocumentTheme,
  ) {
    this.page = doc.addPage([PAGE_W, PAGE_H]);
    this.y = PAGE_H - MARGIN;
  }

  /** Left edge of the active drawing strip (a section column, or the page margin). */
  private get x0(): number {
    return this.region?.x ?? MARGIN;
  }

  /** Width of the active drawing strip. */
  private get w(): number {
    return this.region?.width ?? CONTENT_W;
  }

  newPage(): void {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.y = PAGE_H - MARGIN;
  }

  private ensure(space: number): void {
    if (this.region) return; // region content is pre-measured to fit — never paginate mid-region
    if (this.y - space < MARGIN) this.newPage();
  }

  space(amount: number): void {
    this.y -= amount;
  }

  getY(): number {
    return this.y;
  }

  setY(value: number): void {
    this.y = value;
  }

  /** Page-break before `space` if it no longer fits (the section-level `ensure`). */
  fit(space: number): void {
    this.ensure(space);
  }

  /** Draw `fn` into a fixed x/width strip starting at `startY`; flow state is restored after. */
  renderRegion(x: number, width: number, startY: number, fn: () => void): void {
    const prevRegion = this.region;
    const prevY = this.y;
    this.region = { x, width };
    this.y = startY;
    fn();
    this.region = prevRegion;
    this.y = prevY;
  }

  paragraph(
    text: string,
    opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; gap?: number } = {},
  ): void {
    const size = opts.size ?? this.theme.bodySize;
    const font = opts.bold ? this.fonts.bold : this.fonts.regular;
    const lineHeight = size * LINE_FACTOR;
    for (const line of wrapText(text, font, size, this.w)) {
      this.ensure(lineHeight);
      this.page.drawText(line, {
        x: this.x0,
        y: this.y - size,
        size,
        font,
        color: opts.color ?? INK,
      });
      this.y -= lineHeight;
    }
    this.y -= opts.gap ?? 6;
  }

  /** Styled-run paragraph: per-run bold/italic fonts and underline, wrapped as one flow. */
  richParagraph(
    runs: Run[],
    opts: { size?: number; color?: ReturnType<typeof rgb>; gap?: number } = {},
  ): void {
    const size = opts.size ?? this.theme.bodySize;
    const lineHeight = size * LINE_FACTOR;
    const spaceW = this.fonts.regular.widthOfTextAtSize(' ', size);
    for (const line of layoutRuns(runs, this.fonts, size, this.w)) {
      this.ensure(lineHeight);
      let x = this.x0;
      for (const word of line.words) {
        this.page.drawText(word.text, {
          x,
          y: this.y - size,
          size,
          font: word.font,
          color: opts.color ?? INK,
        });
        if (word.underline) {
          this.page.drawLine({
            start: { x, y: this.y - size - 1.5 },
            end: { x: x + word.width, y: this.y - size - 1.5 },
            thickness: Math.max(0.6, size / 16),
            color: opts.color ?? INK,
          });
        }
        x += word.width + spaceW;
      }
      this.y -= lineHeight;
    }
    this.y -= opts.gap ?? 6;
  }

  divider(): void {
    this.ensure(14);
    this.page.drawLine({
      start: { x: this.x0, y: this.y - 6 },
      end: { x: this.x0 + this.w, y: this.y - 6 },
      thickness: 1,
      color: RULE,
    });
    this.y -= 18;
  }

  image(embedded: EmbeddedImage, widthFraction: number): void {
    const { w, h } = imageDims(embedded, widthFraction, this.w);
    this.ensure(h + 8);
    this.page.drawImage(embedded.image, { x: this.x0, y: this.y - h, width: w, height: h });
    this.y -= h + 8;
  }

  table(rows: string[][], header: boolean): void {
    const cols = rows[0]?.length ?? 0;
    if (cols === 0) return;
    const colW = this.w / cols;
    const pad = 5;
    const size = 10;
    for (let r = 0; r < rows.length; r++) {
      // Wrap with the font the row is actually drawn in — wrapping bold header text with the
      // regular font under-measures it and the drawn text crosses the cell border.
      const font = header && r === 0 ? this.fonts.bold : this.fonts.regular;
      const cells = rows[r]!.map((c) => wrapText(c, font, size, colW - pad * 2));
      const rowLines = Math.max(1, ...cells.map((l) => l.length));
      const rowH = rowLines * (size * 1.3) + pad * 2;
      this.ensure(rowH);
      const top = this.y;
      for (let c = 0; c < cols; c++) {
        const x = this.x0 + c * colW;
        this.page.drawRectangle({
          x,
          y: top - rowH,
          width: colW,
          height: rowH,
          borderColor: RULE,
          borderWidth: 0.75,
          color: header && r === 0 ? rgb(0.96, 0.97, 0.98) : undefined,
        });
        cells[c]!.forEach((line, li) => {
          this.page.drawText(line, {
            x: x + pad,
            y: top - pad - size - li * (size * 1.3),
            size,
            font,
            color: INK,
          });
        });
      }
      this.y = top - rowH;
    }
    this.y -= 10;
  }

  /** Role-coloured caption above a bordered fill box (signature/initials/text/date). */
  field(
    roleName: string,
    label: string,
    required: boolean,
    placeholder: string,
    color: ReturnType<typeof rgb>,
  ): void {
    const boxH = 34;
    this.ensure(boxH + 16);
    this.fieldCaption(roleName, label, required, color);
    this.page.drawRectangle({
      x: this.x0,
      y: this.y - boxH,
      width: this.w,
      height: boxH,
      borderColor: color,
      borderWidth: 1,
    });
    this.page.drawText(fitText(placeholder, this.fonts.regular, 10, this.w - 16), {
      x: this.x0 + 8,
      y: this.y - boxH / 2 - 4,
      size: 10,
      font: this.fonts.regular,
      color: MUTED,
    });
    this.y -= boxH + 12;
  }

  /** A single 12pt checkbox square with its label on one line. */
  checkboxField(
    roleName: string,
    label: string,
    required: boolean,
    color: ReturnType<typeof rgb>,
  ): void {
    this.ensure(28);
    const box = 12;
    this.page.drawRectangle({
      x: this.x0,
      y: this.y - box - 4,
      width: box,
      height: box,
      borderColor: color,
      borderWidth: 1.2,
    });
    this.page.drawText(
      fitText(
        `${label}${required ? ' *' : ''} — ${roleName}`,
        this.fonts.regular,
        10,
        this.w - box - 8,
      ),
      {
        x: this.x0 + box + 8,
        y: this.y - box - 1,
        size: 10,
        font: this.fonts.regular,
        color: INK,
      },
    );
    this.y -= 28;
  }

  /** Caption + one circle per option (radio group). */
  radioField(
    roleName: string,
    label: string,
    required: boolean,
    options: string[],
    color: ReturnType<typeof rgb>,
  ): void {
    this.ensure(14 + options.length * 16 + 8);
    this.fieldCaption(roleName, label, required, color);
    for (const option of options) {
      this.page.drawEllipse({
        x: this.x0 + 6,
        y: this.y - 8,
        xScale: 5,
        yScale: 5,
        borderColor: color,
        borderWidth: 1.2,
      });
      this.page.drawText(fitText(option, this.fonts.regular, 10, this.w - 24), {
        x: this.x0 + 18,
        y: this.y - 11,
        size: 10,
        font: this.fonts.regular,
        color: INK,
      });
      this.y -= 16;
    }
    this.y -= 8;
  }

  /** Caption + a 24pt select-style box showing the placeholder. */
  dropdownField(
    roleName: string,
    label: string,
    required: boolean,
    placeholder: string,
    color: ReturnType<typeof rgb>,
  ): void {
    const boxH = 24;
    this.ensure(14 + boxH + 10);
    this.fieldCaption(roleName, label, required, color);
    this.page.drawRectangle({
      x: this.x0,
      y: this.y - boxH,
      width: this.w,
      height: boxH,
      borderColor: color,
      borderWidth: 1,
    });
    this.page.drawText(fitText(placeholder, this.fonts.regular, 9, this.w - 30), {
      x: this.x0 + 8,
      y: this.y - boxH / 2 - 3.5,
      size: 9,
      font: this.fonts.regular,
      color: MUTED,
    });
    // Chevron glyph on the right edge of the box.
    this.page.drawText('v', {
      x: this.x0 + this.w - 14,
      y: this.y - boxH / 2 - 3.5,
      size: 9,
      font: this.fonts.bold,
      color: MUTED,
    });
    this.y -= boxH + 10;
  }

  private fieldCaption(
    roleName: string,
    label: string,
    required: boolean,
    color: ReturnType<typeof rgb>,
  ): void {
    // Ellipsize — a long role/label combination must not draw across a neighbouring column.
    this.page.drawText(
      fitText(
        `${roleName} · ${label}${required ? ' *' : ''}`.toUpperCase(),
        this.fonts.bold,
        8,
        this.w,
      ),
      {
        x: this.x0,
        y: this.y - 8,
        size: 8,
        font: this.fonts.bold,
        color,
      },
    );
    this.y -= 14;
  }

  /** Bordered e-stamp certificate block on the current (fresh) page. */
  stampCertificate(input: {
    heading: string;
    simulated: boolean;
    lines: [string, string][];
    footnote: string;
  }): void {
    const boxTop = PAGE_H - MARGIN;
    const labelSize = 9;
    const valueSize = 10;
    const rowH = 22;
    const headerH = 54;
    const boxH = headerH + input.lines.length * rowH + 18;

    this.page.drawRectangle({
      x: MARGIN,
      y: boxTop - boxH,
      width: CONTENT_W,
      height: boxH,
      borderColor: INK,
      borderWidth: 1.5,
    });
    this.page.drawRectangle({
      x: MARGIN + 4,
      y: boxTop - boxH + 4,
      width: CONTENT_W - 8,
      height: boxH - 8,
      borderColor: RULE,
      borderWidth: 0.75,
    });

    const headingSize = 15;
    const headingWidth = this.fonts.bold.widthOfTextAtSize(input.heading, headingSize);
    this.page.drawText(input.heading, {
      x: MARGIN + (CONTENT_W - headingWidth) / 2,
      y: boxTop - 30,
      size: headingSize,
      font: this.fonts.bold,
      color: INK,
    });
    if (input.simulated) {
      const badge = 'SIMULATED — NOT A LEGALLY VALID STAMP';
      const badgeWidth = this.fonts.bold.widthOfTextAtSize(badge, 8);
      this.page.drawText(badge, {
        x: MARGIN + (CONTENT_W - badgeWidth) / 2,
        y: boxTop - 44,
        size: 8,
        font: this.fonts.bold,
        color: rgb(0.72, 0.28, 0.15),
      });
    }

    let rowY = boxTop - headerH;
    for (const [label, value] of input.lines) {
      this.page.drawText(label.toUpperCase(), {
        x: MARGIN + 18,
        y: rowY - labelSize,
        size: labelSize - 1,
        font: this.fonts.bold,
        color: MUTED,
      });
      const valueLines = wrapText(value, this.fonts.regular, valueSize, CONTENT_W - 220);
      this.page.drawText(valueLines[0] ?? '', {
        x: MARGIN + 180,
        y: rowY - valueSize,
        size: valueSize,
        font: this.fonts.regular,
        color: INK,
      });
      rowY -= rowH;
    }

    this.y = boxTop - boxH - 16;
    for (const line of wrapText(input.footnote, this.fonts.regular, 8, CONTENT_W)) {
      this.page.drawText(line, {
        x: MARGIN,
        y: this.y - 8,
        size: 8,
        font: this.fonts.regular,
        color: MUTED,
      });
      this.y -= 11;
    }
  }
}

const FIELD_PLACEHOLDER: Record<string, string> = {
  signature: 'Signature',
  initials: 'Initials',
  text: 'Text field',
  date: 'Date',
  checkbox: 'Checkbox',
  dropdown: 'Select an option',
  radio: 'Choose one',
};

const BASE_HEADING_SIZE: Record<1 | 2 | 3, number> = { 1: 22, 2: 16, 3: 13 };

/** Horizontal gap between section columns, and the flow gap under a section. */
const SECTION_COLUMN_GAP = 12;
const SECTION_AFTER_GAP = 10;

function headingSize(level: 1 | 2 | 3, theme: DocumentTheme): number {
  return Math.round(BASE_HEADING_SIZE[level] * theme.headingScale * 10) / 10;
}

function cellText(cell: TableCell, input: RenderInput): string {
  return runsToPlainText(substituteRuns(cell, input.variableValues, input.variables)) || ' ';
}

function measureTable(rows: string[][], header: boolean, fonts: Fonts, width: number): number {
  const cols = rows[0]?.length ?? 0;
  if (cols === 0) return 0;
  const colW = width / cols;
  let h = 0;
  rows.forEach((row, r) => {
    // Same font selection as the draw path (a bold header row wraps wider).
    const font = header && r === 0 ? fonts.bold : fonts.regular;
    const lines = Math.max(1, ...row.map((c) => wrapText(c, font, 10, colW - 10).length));
    h += lines * 13 + 10;
  });
  return h + 10;
}

function measureField(block: FieldBlock): number {
  switch (block.fieldType) {
    case 'checkbox':
      return 28;
    case 'radio':
      return 14 + (block.options?.length ?? 1) * 16 + 8;
    case 'dropdown':
      return 14 + 24 + 10;
    default:
      return 60; // 14 caption + 34 box + 12 after
  }
}

/**
 * Height a block will consume when drawn at `width` — MUST mirror the Layout drawing math above
 * (rich paragraph: layoutRuns lines × size×1.4 + gap; divider: 18; image: dims.h + 8; table rows:
 * maxLines×13 + 10, +10 after; fields per measureField). Sections use this to pre-fit themselves
 * onto a page. `layoutRuns` is shared with the draw path so text can never desync.
 */
function measureBlock(
  block: Block,
  input: RenderInput,
  fonts: Fonts,
  theme: DocumentTheme,
  images: ImageMap,
  width: number,
): number {
  switch (block.type) {
    case 'heading': {
      const size = headingSize(block.level, theme);
      const runs = substituteRuns(block.runs, input.variableValues, input.variables);
      return richLineCount(runs, fonts, size, width) * (size * LINE_FACTOR) + 8;
    }
    case 'text': {
      const size = theme.bodySize;
      const runs = substituteRuns(block.runs, input.variableValues, input.variables);
      return richLineCount(runs, fonts, size, width) * (size * LINE_FACTOR) + 8;
    }
    case 'divider':
      return 18;
    case 'table':
      return measureTable(
        block.rows.map((row) => row.map((cell) => cellText(cell, input))),
        block.header,
        fonts,
        width,
      );
    case 'field':
      return measureField(block);
    case 'image': {
      const embedded = images.get(block.id);
      if (!embedded)
        return wrapText('[image]', fonts.regular, 9, width).length * (9 * LINE_FACTOR) + 6;
      return imageDims(embedded, block.width, width).h + 8;
    }
    case 'section':
    case 'page-break':
      return 0; // neither can appear inside a section column
  }
}

/**
 * Browserless block-document → PDF renderer built on pdf-lib (frameworks live only in adapters).
 * Chosen over react-pdf because pdf-lib runs cleanly inside the Next server runtime (react-pdf's
 * reconciler breaks against Next's vendored React). Pages split at every `page-break`; variables
 * are substituted; run marks draw with the theme family's bold/oblique faces; data-URL PNG/JPEG
 * images embed for real; fields render as labelled, role-coloured boxes. Field-coordinate
 * anchoring in the signed PDF is phase 2.
 */
export class PdfLibRenderer implements PdfRenderer {
  async render(input: RenderInput): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    doc.setTitle(input.title || 'Document');
    const theme = input.theme ?? DEFAULT_THEME;
    const names = FONT_NAMES[theme.fontFamily] ?? FONT_NAMES.helvetica;
    const fonts: Fonts = {
      regular: await doc.embedFont(names.regular),
      bold: await doc.embedFont(names.bold),
      oblique: await doc.embedFont(names.oblique),
      boldOblique: await doc.embedFont(names.boldOblique),
    };
    const images = await embedImages(doc, input.content);
    // SYS-DAU-006 — a stamped agreement opens with the e-stamp certificate page, and the stamp
    // identifiers land in the PDF metadata (the pragmatic stand-in for the reference doc's custom
    // XMP namespace, which pdf-lib cannot author).
    if (input.stamp) {
      doc.setSubject(
        `e-Stamp ${input.stamp.certificateNumber} · ₹${input.stamp.stampValue} · ${input.stamp.payableState}`,
      );
      doc.setKeywords([
        'e-stamp',
        input.stamp.certificateNumber,
        input.stamp.stampId,
        input.stamp.payableState,
      ]);
    }
    const layout = new Layout(doc, fonts, theme);
    // When the user uploaded their actual e-stamp paper, THAT PDF is the legal artifact and the
    // bridge prepends it as page 1 — drawing a generated certificate page too would duplicate it.
    if (input.stamp && !input.stamp.hasUploadedDoc) {
      this.renderStampPage(layout, input.stamp, input.title);
      layout.newPage();
    }
    const pages = paginate(input.content);

    pages.forEach((blocks, pageIndex) => {
      if (pageIndex > 0) layout.newPage();
      for (const block of blocks) this.renderBlock(layout, block, input, images);
    });

    return doc.save();
  }

  /** The e-stamp certificate front page: a bordered certificate block, per Indian e-stamp paper. */
  private renderStampPage(
    layout: Layout,
    stamp: NonNullable<RenderInput['stamp']>,
    title: string,
  ): void {
    layout.stampCertificate({
      heading: 'INDIA e-STAMP CERTIFICATE',
      simulated: stamp.simulated,
      lines: [
        ['Certificate No.', stamp.certificateNumber],
        ['Issued by', stamp.issuedBy],
        ['Issued on', stamp.issuedAt],
        ['Valid until', stamp.validUntil],
        ['Document type', stamp.documentType],
        ['Stamp duty paid', `INR ${stamp.stampValue.toFixed(2)} (${stamp.currency})`],
        ['State', stamp.payableState],
        ['Instrument', title || 'Document'],
        ...(stamp.parties.length > 0
          ? ([['Parties', stamp.parties.join(', ')]] as [string, string][])
          : []),
        ['Status', stamp.status.toUpperCase()],
      ],
      footnote:
        'This e-stamp certificate forms the first page of the instrument. ' +
        'Validity can be checked against the issuing authority using the certificate number.',
    });
  }

  private renderBlock(layout: Layout, block: Block, input: RenderInput, images: ImageMap): void {
    const theme = layout.theme;
    switch (block.type) {
      case 'heading':
        layout.richParagraph(substituteRuns(block.runs, input.variableValues, input.variables), {
          size: headingSize(block.level, theme),
          color: hexColor(theme.accentColor),
          gap: 8,
        });
        break;
      case 'text':
        layout.richParagraph(substituteRuns(block.runs, input.variableValues, input.variables), {
          gap: 8,
        });
        break;
      case 'divider':
        layout.divider();
        break;
      case 'table':
        layout.table(
          block.rows.map((row) => row.map((cell) => cellText(cell, input))),
          block.header,
        );
        break;
      case 'field':
        this.renderField(layout, block, input);
        break;
      case 'image': {
        const embedded = images.get(block.id);
        if (embedded) layout.image(embedded, block.width);
        else layout.paragraph('[image]', { color: MUTED, size: 9, gap: 6 });
        break;
      }
      case 'section':
        this.renderSection(layout, block, input, images);
        break;
      case 'page-break':
        break; // handled by pagination
    }
  }

  private renderField(layout: Layout, block: FieldBlock, input: RenderInput): void {
    const role = input.roles.find((r) => r.id === block.roleId);
    const roleName = role?.name ?? 'Recipient';
    const color = hexColor(role?.color ?? '#6b7280');
    switch (block.fieldType) {
      case 'checkbox':
        layout.checkboxField(roleName, block.label, block.required, color);
        return;
      case 'radio':
        layout.radioField(
          roleName,
          block.label,
          block.required,
          block.options ?? [FIELD_PLACEHOLDER.radio!],
          color,
        );
        return;
      case 'dropdown':
        layout.dropdownField(
          roleName,
          block.label,
          block.required,
          block.placeholder || FIELD_PLACEHOLDER.dropdown!,
          color,
        );
        return;
      default:
        layout.field(
          roleName,
          block.label,
          block.required,
          block.placeholder || FIELD_PLACEHOLDER[block.fieldType] || block.fieldType,
          color,
        );
    }
  }

  /**
   * A styled container with 1–3 side-by-side columns: measure every column, page-break if the
   * whole box no longer fits, draw the background/border rectangle, then draw each column into
   * its own fixed-width region. A section taller than a full page degrades to normal stacked
   * flow (no background) — content is never dropped, only the decoration.
   */
  private renderSection(
    layout: Layout,
    section: SectionBlock,
    input: RenderInput,
    images: ImageMap,
  ): void {
    // Boundary validation (assertBlockDocument) enforces these on every write path; the clamps
    // and the leaf filter below are defence in depth for data persisted before it existed.
    const pad = Math.min(Math.max(0, section.style.padding), 96);
    const columns = section.columns.map((column) =>
      // SectionChild statically excludes these — the cast lets the runtime guard survive types.
      column.filter((child) => {
        const type = (child as Block).type;
        return type !== 'section' && type !== 'page-break';
      }),
    );
    const cols = columns.length || 1;
    const innerW = CONTENT_W - pad * 2;
    const colW = (innerW - SECTION_COLUMN_GAP * (cols - 1)) / cols;
    const heights = columns.map((column) =>
      column.reduce(
        (h, child) => h + measureBlock(child, input, layout.fonts, layout.theme, images, colW),
        0,
      ),
    );
    const sectionH = Math.max(0, ...heights) + pad * 2;

    if (sectionH > PAGE_H - MARGIN * 2) {
      for (const column of columns)
        for (const child of column) this.renderBlock(layout, child, input, images);
      return;
    }

    layout.fit(sectionH);
    const top = layout.getY();
    const fill = section.style.backgroundColor
      ? hexColorOrNull(section.style.backgroundColor)
      : null;
    const border = section.style.borderColor ? hexColorOrNull(section.style.borderColor) : null;
    if (fill || border) {
      layout.page.drawRectangle({
        x: MARGIN,
        y: top - sectionH,
        width: CONTENT_W,
        height: sectionH,
        color: fill ?? undefined,
        borderColor: border ?? undefined,
        borderWidth: border ? 1 : 0,
      });
    }
    columns.forEach((column, i) => {
      const x = MARGIN + pad + i * (colW + SECTION_COLUMN_GAP);
      layout.renderRegion(x, colW, top - pad, () => {
        for (const child of column) this.renderBlock(layout, child, input, images);
      });
    });
    layout.setY(top - sectionH - SECTION_AFTER_GAP);
  }
}

/**
 * Prepend one PDF's pages in front of another (used to put a user-uploaded e-stamp certificate
 * PDF ahead of the rendered instrument). Metadata of the body document wins.
 */
export async function prependPdf(front: Uint8Array, body: Uint8Array): Promise<Uint8Array> {
  const bodyDoc = await PDFDocument.load(body);
  const frontDoc = await PDFDocument.load(front);
  const pages = await bodyDoc.copyPages(frontDoc, frontDoc.getPageIndices());
  pages.forEach((page, i) => bodyDoc.insertPage(i, page));
  return bodyDoc.save();
}
