export interface ActionResult {
  ok: boolean;
  message?: string;
}

export const EMPTY_RESULT: ActionResult = { ok: false };
