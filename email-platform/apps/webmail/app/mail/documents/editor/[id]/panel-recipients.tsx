'use client';

/**
 * Recipients panel: the document's recipient roles (colour-coded), the person bound to each, and
 * the signing order (list order = envelope order; only roles that own ≥1 field and have an email
 * are actually sent — mirrored from the service's signersFor rule).
 */

import { Button, Input } from '@email-platform/ui';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { allFields } from '@email-platform/doc-authoring/domain/blocks';
import { roleColorFor } from '@email-platform/doc-authoring/domain/recipients';
import type { RecipientRole } from '@email-platform/doc-authoring/domain/recipients';
import { useEditor } from './editor-context';

export function RecipientsPanel() {
  const { doc, api } = useEditor();
  const fieldCounts = new Map<string, number>();
  for (const field of allFields(doc.content))
    fieldCounts.set(field.roleId, (fieldCounts.get(field.roleId) ?? 0) + 1);

  const addRole = () =>
    api.apply((d) => ({
      ...d,
      roles: [
        ...d.roles,
        {
          id: `role-${crypto.randomUUID()}`,
          name: `Recipient ${d.roles.length + 1}`,
          color: roleColorFor(d.roles.length),
        },
      ],
    }));

  const renameRole = (id: string, name: string) =>
    api.apply(
      (d) => ({ ...d, roles: d.roles.map((r) => (r.id === id ? { ...r, name } : r)) }),
      `role-name:${id}`,
    );

  const moveRole = (id: string, dir: -1 | 1) =>
    api.apply((d) => {
      const at = d.roles.findIndex((r) => r.id === id);
      const to = at + dir;
      if (at < 0 || to < 0 || to >= d.roles.length) return d;
      const roles = [...d.roles];
      const [moved] = roles.splice(at, 1);
      roles.splice(to, 0, moved!);
      return { ...d, roles };
    });

  const removeRole = (id: string) =>
    api.apply((d) => ({
      ...d,
      roles: d.roles.filter((r) => r.id !== id),
      bindings: d.bindings.filter((b) => b.roleId !== id),
    }));

  const setBinding = (roleId: string, key: 'email' | 'name', value: string) =>
    api.apply(
      (d) => {
        const existing = d.bindings.find((b) => b.roleId === roleId);
        const bindings = existing
          ? d.bindings.map((b) => (b.roleId === roleId ? { ...b, [key]: value } : b))
          : [...d.bindings, { roleId, email: '', [key]: value }];
        return { ...d, bindings };
      },
      `binding:${roleId}:${key}`,
    );

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Recipients</h3>
        <Button variant="outline" size="sm" onClick={addRole}>
          <Plus className="mr-1 size-3.5" aria-hidden="true" />
          Add
        </Button>
      </header>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Signing order follows this list. A recipient is included in the envelope when they own at
        least one field and have an email.
      </p>

      <div className="space-y-2.5">
        {doc.roles.map((role, i) => (
          <RoleCard
            key={role.id}
            role={role}
            index={i}
            count={doc.roles.length}
            fieldCount={fieldCounts.get(role.id) ?? 0}
            email={doc.bindings.find((b) => b.roleId === role.id)?.email ?? ''}
            name={doc.bindings.find((b) => b.roleId === role.id)?.name ?? ''}
            onRename={(name) => renameRole(role.id, name)}
            onMove={(dir) => moveRole(role.id, dir)}
            onRemove={() => removeRole(role.id)}
            onBind={(key, value) => setBinding(role.id, key, value)}
          />
        ))}
      </div>
    </div>
  );
}

function RoleCard({
  role,
  index,
  count,
  fieldCount,
  email,
  name,
  onRename,
  onMove,
  onRemove,
  onBind,
}: {
  role: RecipientRole;
  index: number;
  count: number;
  fieldCount: number;
  email: string;
  name: string;
  onRename: (name: string) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onBind: (key: 'email' | 'name', value: string) => void;
}) {
  const willSign = fieldCount > 0 && email.includes('@');
  return (
    <div className="space-y-1.5 rounded-lg border border-border p-2.5">
      <div className="flex items-center gap-2">
        <span
          className="flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
          style={{ backgroundColor: role.color }}
        >
          {index + 1}
        </span>
        <Input
          value={role.name}
          onChange={(e) => onRename(e.target.value)}
          aria-label="Role name"
          className="h-8 flex-1 text-sm font-medium"
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Move up in signing order"
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          <ArrowUp className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Move down in signing order"
          disabled={index === count - 1}
          onClick={() => onMove(1)}
        >
          <ArrowDown className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${role.name}`}
          className="text-muted-foreground hover:text-destructive"
          disabled={fieldCount > 0}
          title={fieldCount > 0 ? 'Reassign their fields first' : undefined}
          onClick={onRemove}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      <Input
        value={name}
        onChange={(e) => onBind('name', e.target.value)}
        placeholder="Full name (optional)"
        className="h-8 text-xs"
      />
      <Input
        value={email}
        onChange={(e) => onBind('email', e.target.value)}
        placeholder="email@company.com"
        type="email"
        className="h-8 text-xs"
      />
      <p className="text-[11px] text-muted-foreground">
        {fieldCount} field{fieldCount === 1 ? '' : 's'} ·{' '}
        {willSign ? (
          <span className="font-medium text-primary">will be asked to sign</span>
        ) : fieldCount === 0 ? (
          'no fields yet'
        ) : (
          'needs an email'
        )}
      </p>
    </div>
  );
}
