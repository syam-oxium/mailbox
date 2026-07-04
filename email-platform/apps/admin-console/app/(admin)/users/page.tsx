import { Badge, Card, CardContent, CardHeader, CardTitle } from '@email-platform/ui';
import { UserPlus } from 'lucide-react';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { PageShell } from '@app/components/page-shell';
import { initials, avatarClass } from '@app/lib/ui-helpers';
import { CreateUserForm } from './users-form';
import { ResetPasswordForm } from './reset-password-form';

export const dynamic = 'force-dynamic';

export default async function UsersPage() {
  const actor = getActor()!;
  const users = await platform.identity.service.listUsers();
  const domains = (await platform.identity.service.listDomains(actor).catch(() => []))
    .filter((d) => d.status === 'verified')
    .map((d) => d.domain);

  return (
    <PageShell title="Users" description="Provision accounts and manage roles." width="wide">
      <div className="space-y-8">
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Provision a user
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CreateUserForm domains={domains} />
          </CardContent>
        </Card>

        <section aria-labelledby="users-table-heading">
          <h2 id="users-table-heading" className="sr-only">
            All users
          </h2>
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <caption className="sr-only">List of provisioned users with role and status</caption>
              <thead>
                <tr className="border-b border-border bg-secondary/50">
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Name
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Email
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Roles
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                      No users yet.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="border-t border-border">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${avatarClass(
                              u.email,
                            )}`}
                            aria-hidden="true"
                          >
                            {initials(u.displayName || u.email)}
                          </span>
                          <span className="font-medium">{u.displayName}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                      <td className="px-4 py-3">{u.roles.join(', ')}</td>
                      <td className="px-4 py-3">
                        <Badge variant={u.status === 'active' ? 'secondary' : 'destructive'}>
                          {u.status === 'active' ? '● Active' : '○ Suspended'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <ResetPasswordForm userId={u.id} email={u.email} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
