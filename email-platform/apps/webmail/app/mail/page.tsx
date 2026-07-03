import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function MailIndex() {
  redirect('/mail/Inbox');
}
