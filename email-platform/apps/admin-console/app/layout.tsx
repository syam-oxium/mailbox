import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import { cn } from '@email-platform/ui';

const fontSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const fontMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Admin Console — Email Platform',
  description:
    'Workspace administration: identity, domains, mail policy, deliverability, security.',
};

export const viewport: Viewport = {
  themeColor: '#1a1814',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={cn(fontSans.variable, fontMono.variable)}>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <script
          // No-flash theme: apply the saved theme/density before first paint (Doc-2 UI-A11Y-081).
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('ep-theme')||'system';var d=localStorage.getItem('ep-density')||'comfortable';var r=document.documentElement;r.classList.remove('dark','hc');var sysDark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;if(t==='dark'||(t==='system'&&sysDark))r.classList.add('dark');if(t==='hc')r.classList.add('hc');r.dataset.density=d;}catch(e){}})();`,
          }}
        />
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
