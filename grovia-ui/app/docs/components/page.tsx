import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import { components } from "@/lib/registry";

export const metadata = {
  title: "Components",
  description: "Every Grovia UI component, one by one.",
};

export default function ComponentsIndexPage() {
  return (
    <article className="min-w-0">
      <h1 className="text-4xl font-semibold tracking-tight">Components</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        {components.length} components, each on its own page with a live preview,
        source code, installation and usage.
      </p>

      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {components.map((c) => (
          <Link
            key={c.slug}
            href={`/docs/components/${c.slug}`}
            className="group flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-card p-4 shadow-soft transition-shadow hover:shadow-card"
          >
            <div className="min-w-0">
              <p className="font-semibold">{c.name}</p>
              <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                {c.description}
              </p>
            </div>
            <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
          </Link>
        ))}
      </div>
    </article>
  );
}
