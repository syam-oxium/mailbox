import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";

import { components } from "@/lib/registry";
import { Button } from "@/components/ui/button";
import { Toc } from "@/components/docs/toc";

export const metadata = { title: "Introduction" };

export default function DocsHomePage() {
  const toc = [
    { title: "Overview", href: "#overview" },
    { title: "Features", href: "#features" },
    { title: "Get started", href: "#get-started" },
  ];

  const features = [
    ["Warm by default", "A cream canvas, soft floating shadows, black pill buttons and a signature yellow accent."],
    ["Built on Radix", "Accessible, unstyled primitives wired up and themed — keyboard and screen-reader ready."],
    ["Own your code", "Copy-paste components with the shadcn architecture. No black-box dependency."],
    ["Light & dark", "A complete warm dark theme via next-themes and CSS variables."],
    [`${components.length} components`, "Everything from buttons to charts, sidebars and chat elements."],
    ["Type-safe", "Strict TypeScript, CVA variants and sensible, documented props."],
  ];

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-10">
      <article className="min-w-0">
        <span className="inline-flex items-center gap-2 rounded-full bg-highlight px-3 py-1 text-xs font-semibold text-highlight-foreground">
          <Sparkles className="size-3.5" />
          Grovia UI
        </span>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
          Introduction
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Grovia UI is a warm, premium component library and design system built
          with Next.js, Tailwind CSS and Radix UI — following the shadcn
          architecture so you own every line of code.
        </p>

        <section id="overview" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
          <p className="mt-3 leading-7 text-muted-foreground">
            This is not a component library you install as a dependency. It is a
            collection of reusable components you copy into your apps and make
            your own. Pick the components you need, drop them into your{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm">
              components/ui
            </code>{" "}
            folder, and customize them freely. Everything is themed through CSS
            variables, so a single token change re-skins the whole system.
          </p>
        </section>

        <section id="features" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">Features</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {features.map(([title, body]) => (
              <div
                key={title}
                className="rounded-xl border border-border/60 bg-card p-5 shadow-soft"
              >
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="get-started" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">Get started</h2>
          <p className="mt-3 leading-7 text-muted-foreground">
            Head to installation to set up your project, or jump straight into
            the components.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/docs/installation">
                Installation
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/docs/components/button">Browse components</Link>
            </Button>
          </div>
        </section>
      </article>

      <aside className="hidden xl:block">
        <Toc items={toc} />
      </aside>
    </div>
  );
}
