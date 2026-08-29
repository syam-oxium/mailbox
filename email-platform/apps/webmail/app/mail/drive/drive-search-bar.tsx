'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  cn,
} from '@email-platform/ui';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import {
  PLACE_OPTIONS,
  TYPE_OPTIONS,
  WHEN_OPTIONS,
  searchHref,
  type DriveSearchFilters,
} from './drive-search-filters';

interface DriveSearchBarProps {
  filters: DriveSearchFilters;
  /** The folder currently open, enabling the "This folder" scope. */
  folderId?: string | null;
  folderName?: string;
}

/**
 * Drive-wide search box (Google Drive style): free text plus type / modified / place filters. It
 * navigates to `/mail/drive/search`, where the server runs the query — so results are rendered by
 * the same owner-scoped service that renders the listing, and the URL is the whole search state.
 */
export function DriveSearchBar({ filters, folderId = null, folderName }: DriveSearchBarProps) {
  const router = useRouter();
  const [draft, setDraft] = useState(filters.q);
  const [type, setType] = useState(filters.type);
  const [when, setWhen] = useState(filters.when);
  const [place, setPlace] = useState(placeOf(filters));

  // Keep the box in step with the URL (back/forward, or a chip cleared on the results page).
  useEffect(() => {
    setDraft(filters.q);
    setType(filters.type);
    setWhen(filters.when);
    setPlace(placeOf(filters));
  }, [filters]);

  const scopeFolderId = filters.within ?? folderId;
  const submit = (next: Partial<DriveSearchFilters & { place: string }> = {}) => {
    const chosenPlace = next.place ?? place;
    const query = (next.q ?? draft).trim();
    const href = searchHref({
      q: query,
      type: next.type ?? type,
      when: next.when ?? when,
      within: chosenPlace === 'folder' ? (scopeFolderId ?? null) : null,
      trash: chosenPlace === 'trash',
    });
    if (query === '' && (next.type ?? type) === 'any' && chosenPlace !== 'trash') return;
    router.push(href);
  };

  const filtersActive = type !== 'any' || when !== 'any' || place !== 'drive';

  return (
    <form
      role="search"
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="relative min-w-0 flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          name="q"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search in Drive — try “report”, type:pdf or larger:10mb"
          aria-label="Search Drive"
          className="pl-9 pr-9"
        />
        {draft !== '' && (
          <button
            type="button"
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent"
            onClick={() => setDraft('')}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant={filtersActive ? 'secondary' : 'outline'}
            aria-label="Search filters"
          >
            <SlidersHorizontal className="mr-1.5 size-4" aria-hidden="true" />
            Filters
            {filtersActive && (
              <span className={cn('ml-1.5 size-1.5 rounded-full bg-primary')} aria-hidden="true" />
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel>File type</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={type}
            onValueChange={(value) => {
              setType(value);
              submit({ type: value });
            }}
          >
            {TYPE_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Modified</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={when}
            onValueChange={(value) => {
              setWhen(value);
              submit({ when: value });
            }}
          >
            {WHEN_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Where</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={place}
            onValueChange={(value) => {
              setPlace(value);
              submit({ place: value });
            }}
          >
            {PLACE_OPTIONS.filter((o) => o.value !== 'folder' || scopeFolderId).map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.value === 'folder' && folderName ? `In “${folderName}”` : option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button type="submit" size="sm" variant="outline">
        Search
      </Button>
    </form>
  );
}

function placeOf(filters: DriveSearchFilters): string {
  if (filters.trash) return 'trash';
  return filters.within ? 'folder' : 'drive';
}
