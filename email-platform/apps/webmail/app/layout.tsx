import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono, Instrument_Serif } from 'next/font/google';
import { cn } from '@email-platform/ui';
import { PwaRegister } from '@app/components/pwa-register';

const fontSans = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const fontMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

// Instrument Serif — an elegant display serif (single 400 weight) used for the primary headings.
const fontSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Threadmail — mail, calendar & contacts',
  description: 'Threadmail — your mail, calendar, contacts, and shared team mailboxes.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  // Matches the dark theme canvas (hsl(30 4% 10%)) so the browser chrome blends in.
  themeColor: '#1b1a18',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(fontSans.variable, fontMono.variable, fontSerif.variable)}
    >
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
        <PwaRegister />
      </body>
    </html>
  );
}
