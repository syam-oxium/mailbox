export interface ActionResult {
  ok: boolean;
  message?: string;
  /**
   * A generated credential (temp/initial password) to hand off. Returned as its OWN field — never
   * embedded in `message` prose — so the UI can render it in a copyable, unambiguous code chip. A
   * password that ends in punctuation (our generator always ends in `!`) blends into a sentence and
   * gets copied without its last character; a delimited chip removes that whole failure mode.
   */
  password?: string;
}

export const EMPTY_RESULT: ActionResult = { ok: false };
