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

/** Greedy word-wrap honouring explicit newlines; returns WinAnsi-safe display lines. */
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const rawParagraph of text.split('\n')) {
    // Sanitize AFTER the newline split (winAnsiSafe would turn '\n' itself into '?').
    const paragraph = winAnsiSafe(rawParagraph);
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
    this.page.drawText(winAnsiSafe(`${roleName} · ${label}${required ? ' *' : ''}`.toUpperCase()), {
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
      case 'page-break':
        break; // handled by pagination
    }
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
