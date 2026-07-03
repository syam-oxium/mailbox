import type { Metadata } from "next";

import { SiteHeader } from "@/components/site/site-header";
import { DocsNav } from "@/components/docs/docs-sidebar";
import { DocsMobileBar } from "@/components/docs/docs-shell";

export const metadata: Metadata = {
  title: {
    default: "Documentation — Grovia UI",
    template: "%s — Grovia UI",
  },
  description:
    "Documentation for Grovia UI — a warm component library and design system built on Next.js, Tailwind CSS and Radix UI.",
};

export default function DocsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-screen bg-background bg-paper">
      <SiteHeader />
      <DocsMobileBar />

      <div className="container flex-1 items-start pt-24 md:grid md:grid-cols-[220px_minmax(0,1fr)] md:gap-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12">
        {/* Left sidebar (desktop) */}
        <aside className="sticky top-24 hidden h-[calc(100vh-7rem)] shrink-0 md:block">
          <DocsNav />
        </aside>

        {/* Page content */}
        <main className="min-w-0 pb-24 pt-2">{children}</main>
      </div>
    </div>
  );
}
