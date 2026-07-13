import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { paginate, runsToPlainText, type Block, type TableCell } from '../../domain/blocks';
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

function hexColor(hex: string): ReturnType<typeof rgb> {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return MUTED;
  const n = parseInt(m[1]!, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Greedy word-wrap honouring explicit newlines; returns the display lines. */
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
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

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

/** Flowing single-column layout with automatic pagination. */
class Layout {
  page: PDFPage;
  private y: number;

  constructor(
    private readonly doc: PDFDocument,
    private readonly fonts: Fonts,
  ) {
    this.page = doc.addPage([PAGE_W, PAGE_H]);
    this.y = PAGE_H - MARGIN;
  }

  newPage(): void {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.y = PAGE_H - MARGIN;
  }

  private ensure(space: number): void {
    if (this.y - space < MARGIN) this.newPage();
  }

  space(amount: number): void {
    this.y -= amount;
  }

  paragraph(
    text: string,
    opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; gap?: number } = {},
  ): void {
    const size = opts.size ?? 11;
    const font = opts.bold ? this.fonts.bold : this.fonts.regular;
    const lineHeight = size * 1.4;
    for (const line of wrapText(text, font, size, CONTENT_W)) {
      this.ensure(lineHeight);
      this.page.drawText(line, {
        x: MARGIN,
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
      start: { x: MARGIN, y: this.y - 6 },
      end: { x: PAGE_W - MARGIN, y: this.y - 6 },
      thickness: 1,
      color: RULE,
    });
    this.y -= 18;
  }

  table(rows: string[][], header: boolean): void {
    const cols = rows[0]?.length ?? 0;
    if (cols === 0) return;
    const colW = CONTENT_W / cols;
    const pad = 5;
    const size = 10;
    for (let r = 0; r < rows.length; r++) {
      const cells = rows[r]!.map((c) => wrapText(c, this.fonts.regular, size, colW - pad * 2));
      const rowLines = Math.max(1, ...cells.map((l) => l.length));
      const rowH = rowLines * (size * 1.3) + pad * 2;
      this.ensure(rowH);
      const top = this.y;
      for (let c = 0; c < cols; c++) {
        const x = MARGIN + c * colW;
        this.page.drawRectangle({
          x,
          y: top - rowH,
          width: colW,
          height: rowH,
          borderColor: RULE,
          borderWidth: 0.75,
          color: header && r === 0 ? rgb(0.96, 0.97, 0.98) : undefined,
        });
        const font = header && r === 0 ? this.fonts.bold : this.fonts.regular;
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
    this.page.drawText(`${roleName} · ${label}${required ? ' *' : ''}`.toUpperCase(), {
      x: MARGIN,
      y: this.y - 8,
      size: 8,
      font: this.fonts.bold,
      color,
    });
    this.y -= 14;
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - boxH,
      width: CONTENT_W,
      height: boxH,
      borderColor: color,
      borderWidth: 1,
    });
    this.page.drawText(placeholder, {
      x: MARGIN + 8,
      y: this.y - boxH / 2 - 4,
      size: 10,
      font: this.fonts.regular,
      color: MUTED,
    });
    this.y -= boxH + 12;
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

function cellText(cell: TableCell, input: RenderInput): string {
  return runsToPlainText(substituteRuns(cell, input.variableValues, input.variables)) || ' ';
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
    const layout = new Layout(doc, fonts);
    const pages = paginate(input.content);

    pages.forEach((blocks, pageIndex) => {
      if (pageIndex > 0) layout.newPage();
      for (const block of blocks) this.renderBlock(layout, block, input);
    });

    return doc.save();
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
      case 'page-break':
        break; // handled by pagination
    }
  }
}
