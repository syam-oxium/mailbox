import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import {
  BookOpen,
  FolderTree,
  Keyboard,
  Mail,
  PenLine,
  Send,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { PageShell } from '@app/components/page-shell';

export const dynamic = 'force-dynamic';

/** Email address surfaced in the "Contact us" section. Not a secret; safe to inline. */
const SUPPORT_EMAIL = 'support@email-platform.app';

interface HelpTopic {
  id: string;
  icon: LucideIcon;
  title: string;
  body: string;
}

const TOPICS: readonly HelpTopic[] = [
  {
    id: 'getting-started',
    icon: BookOpen,
    title: 'Getting started',
    body: 'Your inbox is on the left. Use the far-left rail to switch between Mail, Calendar, Contacts, and the team inbox. Compose from the pencil button at the top of the folder list.',
  },
  {
    id: 'sending-mail',
    icon: Send,
    title: 'Sending mail',
    body: 'Open the composer, add recipients, and write your message with the rich-text editor. Attach files or a company document, pick a signature, and send — queued messages retry automatically if you are offline.',
  },
  {
    id: 'folders-labels',
    icon: FolderTree,
    title: 'Folders & labels',
    body: 'System folders (Inbox, Sent, Drafts, Archive, Trash) are always available. Create your own labels in Settings → Folders & labels to organize conversations your way.',
  },
  {
    id: 'signatures',
    icon: PenLine,
    title: 'Signatures',
    body: 'Manage personal signatures in Settings → Signatures and choose a default that is added to new messages. Your organization can also provide a shared company signature.',
  },
  {
    id: 'security',
    icon: ShieldCheck,
    title: 'Security',
    body: 'Sessions are protected and incoming HTML is sanitized before it renders. Keep your password private and sign out on shared devices from the account menu.',
  },
];

export default function SupportPage() {
  return (
    <PageShell title="Support" description="Guides, shortcuts, and how to reach us.">
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">
          Everything you need to get the most out of your mailbox. Browse the topics below, or reach
          out and we will help.
        </p>

        <section aria-labelledby="help-topics-heading">
          <h2
            id="help-topics-heading"
            className="mb-3 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Help topics
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {TOPICS.map((topic) => (
              <TopicCard key={topic.id} topic={topic} />
            ))}
          </div>
        </section>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Keyboard className="size-4 text-muted-foreground" aria-hidden="true" />
              Keyboard shortcuts
            </CardTitle>
            <CardDescription>
              Move faster without the mouse. Press{' '}
              <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 text-xs font-medium">
                ?
              </kbd>{' '}
              anywhere, or open the shortcuts dialog from the top bar, to see the full list.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
              Contact us
            </CardTitle>
            <CardDescription>
              Still stuck? Email our support team and we will get back to you.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center gap-2 rounded-full border border-input bg-secondary/60 px-4 py-2 text-sm font-medium shadow-soft transition-colors hover:bg-secondary focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Mail className="size-4" aria-hidden="true" />
              {SUPPORT_EMAIL}
            </a>
          </CardContent>
        </Card>
      </div>
    </PageShell>
  );
}

function TopicCard({ topic }: { topic: HelpTopic }) {
  const { icon: Icon, title, body } = topic;
  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-highlight/40 text-highlight-foreground">
            <Icon className="size-4" aria-hidden="true" />
          </span>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{body}</p>
      </CardContent>
    </Card>
  );
}
