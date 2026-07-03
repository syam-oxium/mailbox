/**
 * Minimal, defensive RFC-5322 header parsing. We unfold folded headers and split into
 * name/value pairs. All content is treated as untrusted data (Doc-1 §12.5).
 */
export interface ParsedHeader {
  name: string;
  value: string;
}

export interface ParsedMessage {
  headers: ParsedHeader[];
  body: string;
}

export function parseMessage(raw: string): ParsedMessage {
  const normalized = raw.replace(/\r\n/g, '\n');
  const sep = normalized.indexOf('\n\n');
  const headerBlock = sep === -1 ? normalized : normalized.slice(0, sep);
  const body = sep === -1 ? '' : normalized.slice(sep + 2);

  const unfolded = headerBlock.replace(/\n[ \t]+/g, ' ');
  const headers: ParsedHeader[] = [];
  for (const line of unfolded.split('\n')) {
    if (line.trim() === '') continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    headers.push({ name: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() });
  }
  return { headers, body };
}

export function getHeader(message: ParsedMessage, name: string): string | undefined {
  const lower = name.toLowerCase();
  return message.headers.find((h) => h.name.toLowerCase() === lower)?.value;
}

/** Guards against CRLF header injection when constructing outbound headers. */
export function assertSafeHeaderValue(value: string): void {
  if (/[\r\n\0]/.test(value)) {
    throw new Error('Header value contains illegal control characters (possible injection)');
  }
}
