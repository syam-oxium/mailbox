import type { StoredMessage } from './message';

/** Filters / rules engine (Doc-1 SYS-MBX-006). */
export type ConditionField = 'from' | 'to' | 'subject' | 'body';
export type ConditionOp = 'contains' | 'equals';

export interface RuleCondition {
  field: ConditionField;
  op: ConditionOp;
  value: string;
}

export interface RuleActions {
  addLabelIds?: string[];
  moveToFolder?: string;
  markRead?: boolean;
  star?: boolean;
  forwardTo?: string;
  skipInbox?: boolean;
}

export interface Rule {
  id: string;
  /** All conditions must match (AND). */
  conditions: RuleCondition[];
  actions: RuleActions;
  enabled: boolean;
}

function fieldValue(msg: StoredMessage, field: ConditionField): string {
  switch (field) {
    case 'from':
      return msg.from;
    case 'to':
      return msg.to.join(' ');
    case 'subject':
      return msg.subject;
    case 'body':
      return msg.body;
  }
}

function conditionMatches(msg: StoredMessage, c: RuleCondition): boolean {
  const v = fieldValue(msg, c.field).toLowerCase();
  const target = c.value.toLowerCase();
  return c.op === 'equals' ? v === target : v.includes(target);
}

export interface RuleEffect {
  labelIds: string[];
  folder?: string;
  markRead: boolean;
  star: boolean;
  forwards: string[];
}

/** Apply enabled rules in order, accumulating effects (Doc-1 SYS-MBX-006). */
export function applyRules(msg: StoredMessage, rules: Rule[]): RuleEffect {
  const effect: RuleEffect = { labelIds: [], markRead: false, star: false, forwards: [] };
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (!rule.conditions.every((c) => conditionMatches(msg, c))) continue;
    const a = rule.actions;
    if (a.addLabelIds) effect.labelIds.push(...a.addLabelIds);
    if (a.moveToFolder) effect.folder = a.moveToFolder;
    if (a.skipInbox && !a.moveToFolder) effect.folder = 'Archive';
    if (a.markRead) effect.markRead = true;
    if (a.star) effect.star = true;
    if (a.forwardTo) effect.forwards.push(a.forwardTo);
  }
  effect.labelIds = [...new Set(effect.labelIds)];
  return effect;
}
