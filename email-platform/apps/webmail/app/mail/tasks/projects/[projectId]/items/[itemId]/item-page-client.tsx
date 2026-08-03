'use client';

import { useEffect } from 'react';
import type { ItemDetailVM } from '../../../../work-lib';
import { useWork } from '../../../../components/work-context';
import { ItemPeek } from '../../../../components/item-peek';

/**
 * The full item route simply opens the peek panel over the project board so the item is
 * deep-linkable while sharing one detail implementation.
 */
export function ItemPageClient({ initialDetail }: { initialDetail: ItemDetailVM }) {
  const { openItem } = useWork();
  useEffect(() => {
    openItem(initialDetail.item.id);
  }, [openItem, initialDetail.item.id]);
  return (
    <div>
      <p className="text-sm text-muted-foreground">
        {initialDetail.item.key} — {initialDetail.item.title}
      </p>
      <ItemPeek />
    </div>
  );
}
