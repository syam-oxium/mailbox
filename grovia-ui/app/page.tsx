import Link from "next/link";
import { ArrowRight, Component } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site/site-header";
import { Hero } from "@/components/site/hero";
import { LogoCloud } from "@/components/site/logo-cloud";
import { Integrations } from "@/components/site/integrations";
import { FeatureTabs } from "@/components/site/feature-tabs";
import { SiteFooter } from "@/components/site/site-footer";

export default function HomePage() {
  return (
    <div className="relative min-h-screen bg-background bg-paper">
      <SiteHeader />

      <main className="flex flex-col gap-24 pb-24 pt-28 sm:gap-32 sm:pt-32">
        <section className="container">
          <Hero />
        </section>

        <section className="container">
          <LogoCloud />
        </section>

        <section className="container">
          <Integrations />
        </section>

        <section className="container">
          <FeatureTabs />
        </section>

        {/* Component-library CTA */}
        <section className="container">
          <div className="relative overflow-hidden rounded-xl border border-border/60 bg-card p-8 shadow-card sm:p-14">
            <div className="bg-plus-grid pointer-events-none absolute inset-0 opacity-60" />
            <div className="relative mx-auto flex max-w-2xl flex-col items-center text-center">
              <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-highlight px-3 py-1 text-xs font-semibold text-highlight-foreground">
                <Component className="size-3.5" />
                48+ components
              </span>
              <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                Everything you need, in one warm design system
              </h2>
              <p className="mt-4 text-balance text-muted-foreground sm:text-lg">
                A complete, shadcn-style component library — buttons, dialogs,
                tables, charts, forms and more — all themed in the Grovia style
                and ready to drop into your next product.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Button asChild size="lg">
                  <Link href="/components">
                    Explore components
                    <span className="grid size-6 place-items-center rounded-full bg-primary-foreground/95">
                      <ArrowRight className="size-3.5 text-primary" />
                    </span>
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/components">View the gallery</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
