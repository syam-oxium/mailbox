'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  LogoMark,
} from '@email-platform/ui';
import { Lock } from 'lucide-react';
import { unlockShareLink } from './actions';

/**
 * The gate on a password-protected link. Deliberately says nothing about what is behind it — not
 * the file name, not who shared it — until the password is right.
 */
export function ShareUnlock({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="space-y-3">
          <LogoMark className="size-7" />
          <CardTitle className="flex items-center gap-2 text-lg">
            <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
            This link is protected
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Enter the password you were given to open the shared item.
          </p>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              startTransition(async () => {
                const result = await unlockShareLink(token, password);
                if (result.ok) {
                  setPassword('');
                  router.refresh();
                } else {
                  setError(result.message ?? 'That password is not correct.');
                }
              });
            }}
          >
            <Input
              autoFocus
              type="password"
              value={password}
              autoComplete="current-password"
              aria-label="Link password"
              placeholder="Password"
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button type="submit" className="w-full" disabled={pending || password === ''}>
              {pending ? 'Checking…' : 'Open'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
