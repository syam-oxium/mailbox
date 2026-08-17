'use server';

import { revalidatePath } from 'next/cache';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import type { ActionResult } from '@app/lib/action-types';

const GB = 1024 ** 3;

/**
 * Pin (or clear) one organisation's share of the Drive storage pool. The form posts the quota in
 * GB; an empty value returns the organisation to the automatic equal split. Bound to useFormState.
 */
export async function setOrgStorageQuota(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };

  const orgId = String(formData.get('orgId') ?? '').trim();
  if (orgId === '') return { ok: false, message: 'Missing organisation.' };
  const raw = String(formData.get('quotaGb') ?? '').trim();

  try {
    if (raw === '') {
      await platform.drive.setOrgQuota(orgId, null);
      revalidatePath('/storage');
      return { ok: true, message: 'Back to the automatic equal split.' };
    }
    const gb = Number(raw);
    if (!Number.isFinite(gb) || gb < 0) {
      return { ok: false, message: 'Enter the quota as a number of GB (0 or more).' };
    }
    await platform.drive.setOrgQuota(orgId, Math.round(gb * GB));
    revalidatePath('/storage');
    return { ok: true, message: `Quota pinned at ${gb} GB.` };
  } catch (error: unknown) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not update the quota.',
    };
  }
}
