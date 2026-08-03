'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from '@email-platform/ui';
import { Plus } from 'lucide-react';
import { createProjectAction } from '../work-actions';

const COLORS = [
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#f97316',
  '#6366f1',
];

/** "New project" dialog: name, identifier (auto-suggested), description, color and icon. */
export function NewProjectButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [identifierTouched, setIdentifierTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState(COLORS[0] ?? '#3b82f6');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const suggestIdentifier = (value: string) =>
    value
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3);

  const submit = () => {
    if (!name.trim()) {
      setError('Enter a project name.');
      return;
    }
    startTransition(async () => {
      const result = await createProjectAction({
        name: name.trim(),
        identifier: identifier.trim() || undefined,
        description: description.trim() || undefined,
        icon: icon.trim() || undefined,
        color,
      });
      if (result.ok) {
        setOpen(false);
        setName('');
        setIdentifier('');
        setIdentifierTouched(false);
        setDescription('');
        setIcon('');
        setError(null);
        router.push(`/mail/tasks/projects/${result.message}`);
        router.refresh();
      } else {
        setError(result.message ?? 'Something went wrong.');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" className="h-8 gap-1.5" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" />
        New project
      </Button>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            Projects hold work items, cycles and modules with their own workflow states.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <label className="space-y-1 text-xs text-muted-foreground">
              Name
              <Input
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!identifierTouched) setIdentifier(suggestIdentifier(e.target.value));
                }}
                placeholder="Website Revamp"
                className="mt-1"
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Identifier
              <Input
                value={identifier}
                onChange={(e) => {
                  setIdentifierTouched(true);
                  setIdentifier(e.target.value.toUpperCase());
                }}
                placeholder="WEB"
                maxLength={6}
                className="mt-1 font-mono uppercase"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs text-muted-foreground">
            Description
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="What is this project about?"
              className="mt-1"
            />
          </label>
          <div className="flex items-end gap-3">
            <label className="w-24 space-y-1 text-xs text-muted-foreground">
              Icon (emoji)
              <Input
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                placeholder="🚀"
                maxLength={4}
                className="mt-1 text-center"
              />
            </label>
            <div className="flex-1 space-y-1.5">
              <Label className="text-xs text-muted-foreground">Color</Label>
              <div className="flex gap-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Color ${c}`}
                    aria-pressed={color === c}
                    onClick={() => setColor(c)}
                    className="size-6 rounded-full border-2 transition-transform hover:scale-110"
                    style={{
                      backgroundColor: c,
                      borderColor: color === c ? 'white' : 'transparent',
                      outline: color === c ? `2px solid ${c}` : 'none',
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            Create project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
