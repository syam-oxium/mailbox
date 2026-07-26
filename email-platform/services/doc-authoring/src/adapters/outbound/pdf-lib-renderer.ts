import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  paginate,
  runsToPlainText,
  type Block,
  type SectionBlock,
  type TableCell,
} from '../../domain/blocks';
import { substituteRuns } from '../../domain/variables';
import type { PdfRenderer, RenderInput } from '../../ports/outbound/repositories';

// A4 portrait, points.
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 56;
const CONTENT_W = PAGE_W - MARGIN * 2;
const INK = rgb(0.12, 0.14, 0.18);
const MUTED = rgb(0.42, 0.45, 0.5);
const RULE = rgb(0.84, 0.86, 0.89);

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
  ' ': ' ',
};

/**
 * Helvetica (WinAnsi) cannot encode code points outside Latin-1 — drawText would THROW mid-render
 * on Devanagari/CJK party names, emoji, or a typed ₹ (same crash class fixed in the documents
 * service's stamper). Replace anything unencodable with '?'; a Unicode-embedded font is phase 2.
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
    const size = opts.size ?? 11;
    const font = opts.bold ? this.fonts.bold : this.fonts.regular;
    const lineHeight = size * 1.4;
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

  field(
    roleName: string,
    label: string,
    required: boolean,
    placeholder: string,
    color: ReturnType<typeof rgb>,
  ): void {
    const boxH = 34;
    this.ensure(boxH + 16);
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
    this.page.drawRectangle({
      x: this.x0,
      y: this.y - boxH,
      width: this.w,
      height: boxH,
      borderColor: color,
      borderWidth: 1,
    });
    this.page.drawText(placeholder, {
      x: this.x0 + 8,
      y: this.y - boxH / 2 - 4,
      size: 10,
      font: this.fonts.regular,
      color: MUTED,
    });
    this.y -= boxH + 12;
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
};

const HEADING_SIZE: Record<1 | 2 | 3, number> = { 1: 22, 2: 16, 3: 13 };

/** Horizontal gap between section columns, and the flow gap under a section. */
const SECTION_COLUMN_GAP = 12;
const SECTION_AFTER_GAP = 10;

function cellText(cell: TableCell, input: RenderInput): string {
  return runsToPlainText(substituteRuns(cell, input.variableValues, input.variables)) || ' ';
}

function measureParagraph(
  text: string,
  font: PDFFont,
  size: number,
  width: number,
  gap: number,
): number {
  return wrapText(text, font, size, width).length * (size * 1.4) + gap;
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

/**
 * Height a block will consume when drawn at `width` — MUST mirror the Layout drawing math above
 * (paragraph: lines×size×1.4 + gap; divider: 18; table rows: maxLines×13 + 10, +10 after; field:
 * 14 label + 34 box + 12 after). Sections use this to pre-fit themselves onto a page.
 */
function measureBlock(block: Block, input: RenderInput, fonts: Fonts, width: number): number {
  switch (block.type) {
    case 'heading':
      return measureParagraph(
        runsToPlainText(substituteRuns(block.runs, input.variableValues, input.variables)),
        fonts.bold,
        HEADING_SIZE[block.level],
        width,
        8,
      );
    case 'text':
      return measureParagraph(
        runsToPlainText(substituteRuns(block.runs, input.variableValues, input.variables)),
        fonts.regular,
        11,
        width,
        8,
      );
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
      return 60;
    case 'image':
      return measureParagraph('[image]', fonts.regular, 9, width, 6);
    case 'section':
    case 'page-break':
      return 0; // neither can appear inside a section column
  }
}

/**
 * Browserless block-document → PDF renderer built on pdf-lib (frameworks live only in adapters).
 * Chosen over react-pdf because pdf-lib runs cleanly inside the Next server runtime (react-pdf's
 * reconciler breaks against Next's vendored React). Pages split at every `page-break`; variables
 * are substituted; fields render as labelled, role-coloured boxes. Field-coordinate anchoring in
 * the signed PDF is phase 2.
 */
export class PdfLibRenderer implements PdfRenderer {
  async render(input: RenderInput): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    doc.setTitle(input.title || 'Document');
    const fonts: Fonts = {
      regular: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
    };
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
    const layout = new Layout(doc, fonts);
    // When the user uploaded their actual e-stamp paper, THAT PDF is the legal artifact and the
    // bridge prepends it as page 1 — drawing a generated certificate page too would duplicate it.
    if (input.stamp && !input.stamp.hasUploadedDoc) {
      this.renderStampPage(layout, input.stamp, input.title);
      layout.newPage();
    }
    const pages = paginate(input.content);

    pages.forEach((blocks, pageIndex) => {
      if (pageIndex > 0) layout.newPage();
      for (const block of blocks) this.renderBlock(layout, block, input);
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

  private renderBlock(layout: Layout, block: Block, input: RenderInput): void {
    switch (block.type) {
      case 'heading':
        layout.paragraph(
          runsToPlainText(substituteRuns(block.runs, input.variableValues, input.variables)),
          {
            size: HEADING_SIZE[block.level],
            bold: true,
            gap: 8,
          },
        );
        break;
      case 'text':
        layout.paragraph(
          runsToPlainText(substituteRuns(block.runs, input.variableValues, input.variables)),
          {
            gap: 8,
          },
        );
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
      case 'field': {
        const role = input.roles.find((r) => r.id === block.roleId);
        layout.field(
          role?.name ?? 'Recipient',
          block.label,
          block.required,
          FIELD_PLACEHOLDER[block.fieldType] ?? block.fieldType,
          hexColor(role?.color ?? '#6b7280'),
        );
        break;
      }
      case 'image':
        // Images are embedded from data URLs by the app-side renderer path; a browserless base
        // layout skips them for v1 rather than block on binary decoding.
        layout.paragraph('[image]', { color: MUTED, size: 9, gap: 6 });
        break;
      case 'section':
        this.renderSection(layout, block, input);
        break;
      case 'page-break':
        break; // handled by pagination
    }
  }

  /**
   * A styled container with 1–3 side-by-side columns: measure every column, page-break if the
   * whole box no longer fits, draw the background/border rectangle, then draw each column into
   * its own fixed-width region. A section taller than a full page degrades to normal stacked
   * flow (no background) — content is never dropped, only the decoration.
   */
  private renderSection(layout: Layout, section: SectionBlock, input: RenderInput): void {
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
      column.reduce((h, child) => h + measureBlock(child, input, layout.fonts, colW), 0),
    );
    const sectionH = Math.max(0, ...heights) + pad * 2;

    if (sectionH > PAGE_H - MARGIN * 2) {
      for (const column of columns)
        for (const child of column) this.renderBlock(layout, child, input);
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
        for (const child of column) this.renderBlock(layout, child, input);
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
