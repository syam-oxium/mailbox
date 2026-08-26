'use client';

/**
 * Library panel: named, reusable block bundles over the content-library store (SYS-DAU-008).
 * Saving captures the CURRENT document's blocks by value; Insert appends an item's blocks at the
 * document end with every id re-minted, so an inserted bundle never aliases the stored item or
 * any earlier insert of it.
 */

import { useEffect, useMemo, useState } from 'react';
import { Button, Input } from '@email-platform/ui';
import { BookmarkPlus, CornerDownLeft, Trash2 } from 'lucide-react';
import { cloneBlockWithNewIds } from '@email-platform/doc-authoring/domain/blocks';
import type { LibraryItem } from '@email-platform/doc-authoring/domain/library-item';
import { deleteLibraryItem, listLibraryItems, saveLibraryItem } from '../../library-actions';
import { uid } from './block-ops';
import { useEditor } from './editor-context';

export function LibraryPanel() {
  const { doc, api, readOnly } = useEditor();
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listLibraryItems().then((result) => {
      if (cancelled) return;
      if (result.ok) setItems(result.items ?? []);
      else setError(result.message ?? 'Could not load the library.');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!items) return [];
    if (!q) return items;
    return items.filter(
      (i) => i.name.toLowerCase().includes(q) || i.preview.toLowerCase().includes(q),
    );
  }, [items, query]);

  const doSave = async () => {
    const name = saveName.trim();
    if (!name || saving) return;
    setSaving(true);
    setError(null);
    const result = await saveLibraryItem(name, doc.content);
    setSaving(false);
    if (result.ok) {
      setItems(result.items ?? items);
      setSaveName('');
    } else {
      setError(result.message ?? 'Could not save the item.');
    }
  };

  const doInsert = (item: LibraryItem) => {
    if (readOnly) return;
    // By value, ids re-minted — the domain's duplicate primitive over every top-level block.
    const cloned = item.content.map((block) => cloneBlockWithNewIds(block, () => uid('b')));
    api.apply((d) => ({ ...d, content: [...d.content, ...cloned] }));
  };

  const doDelete = async (item: LibraryItem) => {
    if (!window.confirm(`Delete "${item.name}" from your library? This cannot be undone.`)) return;
    setError(null);
    const result = await deleteLibraryItem(item.id);
    if (result.ok) setItems(result.items ?? (items ?? []).filter((i) => i.id !== item.id));
    else setError(result.message ?? 'Could not delete the item.');
  };

  return (
    <div className="space-y-4">
      <header>
        <h3 className="text-sm font-semibold">Library</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Reusable content you can insert into any document. Inserted blocks are independent
          copies, appended at the end.
        </p>
      </header>

      <div className="space-y-1.5 rounded-md border border-border p-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Save this document as an item
        </p>
        <div className="flex gap-1.5">
          <Input
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void doSave()}
            placeholder="Item name"
            aria-label="Library item name"
            className="h-9 flex-1"
            disabled={saving}
          />
          <Button
            size="sm"
            className="h-9"
            onClick={() => void doSave()}
            disabled={!saveName.trim() || saving}
            aria-label="Save this document to the library"
          >
            <BookmarkPlus className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search items"
        aria-label="Search library items"
        className="h-9"
      />

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}

      {items === null ? (
        <p className="text-xs text-muted-foreground">Loading your library…</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-4 text-center">
          <p className="text-sm font-semibold">
            {query.trim() ? 'No items match' : 'No library items yet'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {query.trim()
              ? 'Try a different search term.'
              : 'Save this document above to reuse its blocks anywhere.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((item) => (
            <ItemCard key={item.id} item={item} onInsert={doInsert} onDelete={doDelete} />
          ))}
        </div>
      )}
    </div>
  );
}

function ItemCard({
  item,
  onInsert,
  onDelete,
}: {
  item: LibraryItem;
  onInsert: (item: LibraryItem) => void;
  onDelete: (item: LibraryItem) => void;
}) {
  const updated = new Date(item.updatedAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return (
    <div className="space-y-1 rounded-md border border-border p-2">
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={item.name}>
          {item.name}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Insert ${item.name} at the end of the document`}
          title="Insert at the end of the document"
          onClick={() => onInsert(item)}
        >
          <CornerDownLeft className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete library item ${item.name}`}
          className="text-muted-foreground hover:text-destructive"
          onClick={() => void onDelete(item)}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      {item.preview && (
        <p className="line-clamp-2 text-xs text-muted-foreground">{item.preview}</p>
      )}
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground/80">
        Updated {updated}
      </p>
    </div>
  );
}
