import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { ValidationError } from '@email-platform/domain-core';
import type {
  CertificateData,
  CertificateSigner,
  PdfStamper,
} from '../../ports/outbound/repositories';

// A4 portrait, points.
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 56;
const INK = rgb(0.13, 0.15, 0.19);
const MUTED = rgb(0.42, 0.45, 0.5);
const RULE = rgb(0.85, 0.87, 0.9);
/** Vertical room one signer block needs (drawn signature + identity lines). */
const SIGNER_BLOCK_H = 118;

function dataUrlToPng(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice('data:image/png;base64,'.length);
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/** ASCII stand-ins for typographic characters that read badly as '?'. */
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
 * Helvetica is WinAnsi-encoded: `drawText` THROWS on any code point it cannot encode (CJK,
 * Cyrillic, Arabic, emoji, …), which would fail finalize after every signer has signed. Replace
 * what Latin-1 can't express with '?' — the typed-name consent is still recorded verbatim in the
 * envelope JSON. A Unicode-capable embedded font is the phase-2 upgrade.
 */
function winAnsiSafe(text: string): string {
  let out = '';
  for (const ch of text) {
    const mapped = TYPOGRAPHIC[ch] ?? ch;
    const cp = mapped.codePointAt(0) ?? 0;
    if (cp === 0xfe0e || cp === 0xfe0f) continue; // emoji variation selectors: drop, don't '?'
    // Astral code points (emoji, CJK extensions) iterate as length-2 strings — they must be
    // replaced too, not just BMP chars above Latin-1.
    out += cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || cp > 0xff ? '?' : mapped;
  }
  return out;
}

/**
 * Appends a human-readable "Signature Certificate" page (paginating when many signers) to the
 * signed PDF: document fingerprint, envelope id, and per-signer identity + drawn signature. The
 * cryptographic tamper-evidence is the platform seal over the FINAL bytes (rsa-sealer.ts) — this
 * page is the human-facing record. PAdES-embedded signatures are phase 2
 * (docs/adr/doc-signing-control-plan.md).
 */
export class PdfLibStamper implements PdfStamper {
  /** Full parse, not just a magic-byte sniff — a corrupt body would only surface at finalize. */
  async assertReadable(pdf: Uint8Array): Promise<void> {
    try {
      const doc = await PDFDocument.load(pdf);
      // load() is lenient and can "succeed" on garbage with a broken catalog; touching the page
      // tree is what appendCertificate will actually need, so probe it here.
      if (doc.getPageCount() < 1) throw new Error('no pages');
    } catch {
      throw new ValidationError('this file is not a readable PDF');
    }
  }

  async appendCertificate(pdf: Uint8Array, certificate: CertificateData): Promise<Uint8Array> {
    let doc: PDFDocument;
    try {
      doc = await PDFDocument.load(pdf);
    } catch {
      throw new ValidationError('the stored file is not a readable PDF');
    }
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);

    let page = doc.addPage([PAGE_W, PAGE_H]);
    let y = PAGE_H - MARGIN;

    const text = (
      value: string,
      opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number } = {},
    ): void => {
      const size = opts.size ?? 10;
      page.drawText(winAnsiSafe(value), {
        x: MARGIN,
        y: y - size,
        size,
        font: opts.font ?? font,
        color: opts.color ?? INK,
        maxWidth: PAGE_W - MARGIN * 2,
      });
      y -= size + (opts.gap ?? 6);
    };
    const rule = (): void => {
      page.drawLine({
        start: { x: MARGIN, y },
        end: { x: PAGE_W - MARGIN, y },
        thickness: 0.75,
        color: RULE,
      });
      y -= 14;
    };
    const header = (continued: boolean): void => {
      y = PAGE_H - MARGIN;
      text(`Signature Certificate${continued ? ' (continued)' : ''}`, {
        size: 18,
        font: bold,
        gap: 10,
      });
      if (!continued) {
        text(certificate.documentTitle, { size: 12, font: bold, gap: 8 });
        text(`Envelope ${certificate.requestId} · Completed ${certificate.completedAt}`, {
          color: MUTED,
          gap: 4,
        });
        text(`Source document SHA-256: ${certificate.documentSha256}`, {
          size: 8,
          color: MUTED,
          gap: 8,
        });
      }
      rule();
    };

    header(false);

    for (const signer of certificate.signers) {
      // Field responses stretch the block — account for them before the page-break check.
      const blockH = SIGNER_BLOCK_H + (signer.responses?.length ?? 0) * 14;
      if (y - blockH < MARGIN) {
        page = doc.addPage([PAGE_W, PAGE_H]);
        header(true);
      }
      y = await this.drawSigner(doc, page, font, bold, signer, y);
    }

    if (y - 40 < MARGIN) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
    }
    text(
      'This document was electronically signed. The platform sealed the final file with an RSA-SHA256',
      { size: 8, color: MUTED, gap: 3 },
    );
    text(
      'signature over its SHA-256 fingerprint; the seal and public key are stored in the envelope record.',
      { size: 8, color: MUTED, gap: 3 },
    );

    return new Uint8Array(await doc.save());
  }

  private async drawSigner(
    doc: PDFDocument,
    page: PDFPage,
    font: PDFFont,
    bold: PDFFont,
    signer: CertificateSigner,
    startY: number,
  ): Promise<number> {
    let y = startY;
    page.drawText(winAnsiSafe(signer.name), {
      x: MARGIN,
      y: y - 11,
      size: 11,
      font: bold,
      color: INK,
    });
    y -= 17;
    const lines = [
      `Email: ${signer.email}`,
      `Signed: ${signer.signedAt}${signer.ip ? ` · IP ${signer.ip}` : ''}`,
      `Consent (typed name): ${signer.typedName}`,
      // Submitted field responses, one per line, values hard-capped so a long answer cannot
      // overrun the page (the verbatim value lives in the envelope record).
      ...(signer.responses ?? []).map((r) => {
        const value = r.value.length > 90 ? `${r.value.slice(0, 90)}...` : r.value;
        return `${r.label}: ${value}`;
      }),
    ];
    for (const line of lines) {
      page.drawText(winAnsiSafe(line), { x: MARGIN, y: y - 9, size: 9, font, color: MUTED });
      y -= 14;
    }
    if (signer.signatureImage) {
      try {
        const png = await doc.embedPng(dataUrlToPng(signer.signatureImage));
        const scaled = png.scaleToFit(180, 48);
        page.drawImage(png, {
          x: MARGIN,
          y: y - scaled.height - 2,
          width: scaled.width,
          height: scaled.height,
        });
        y -= scaled.height + 8;
      } catch {
        // An unparseable drawn image never blocks completion — the typed-name consent line stands.
      }
    }
    y -= 12;
    return y;
  }
}
