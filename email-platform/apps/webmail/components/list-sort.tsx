'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { Button } from '@email-platform/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@email-platform/ui/dropdown-menu';
import { ArrowDownWideNarrow } from 'lucide-react';

type Sort = 'newest' | 'oldest';

/** Conversation sort control (Doc-2 UI-QUEUE). Persists in the URL so the view is shareable. */
export function ListSort({ sort }: { sort: Sort }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function choose(next: string) {
    const sp = new URLSearchParams(params.toString());
    sp.set('sort', next);
    router.push(`${pathname}?${sp.toString()}`);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Sort: ${sort === 'newest' ? 'Newest first' : 'Oldest first'}`}
          className="text-muted-foreground hover:text-foreground"
        >
          <ArrowDownWideNarrow className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuRadioGroup value={sort} onValueChange={choose}>
          <DropdownMenuRadioItem value="newest">Newest first</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="oldest">Oldest first</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
