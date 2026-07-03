import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

import {
  components,
  componentSlugs,
  getComponent,
} from "@/lib/registry";
import { getDemoSource } from "@/lib/get-demo-source";
import { demoRegistry } from "@/components/docs/demo-registry";
import { ComponentPreview } from "@/components/docs/component-preview";
import { CodeBlock } from "@/components/docs/code-block";
import { Toc } from "@/components/docs/toc";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export function generateStaticParams() {
  return componentSlugs.map((slug) => ({ slug }));
}

export function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Metadata {
  const item = getComponent(params.slug);
  if (!item) return {};
  return { title: item.name, description: item.description };
}

const toPascal = (slug: string) =>
  slug
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");

export default async function ComponentDocPage({
  params,
}: {
  params: { slug: string };
}) {
  const item = getComponent(params.slug);
  const Demo = demoRegistry[params.slug];
  if (!item || !Demo) notFound();

  const source = await getDemoSource(params.slug);

  const index = componentSlugs.indexOf(params.slug);
  const prev = index > 0 ? components[index - 1] : null;
  const next =
    index < componentSlugs.length - 1 ? components[index + 1] : null;

  const installCmd = item.dependencies?.length
    ? `npm install ${item.dependencies.join(" ")}`
    : null;

  const usage = `import { ${toPascal(params.slug)} } from "@/components/ui/${params.slug}"`;

  const toc = [
    { title: "Installation", href: "#installation" },
    { title: "Usage", href: "#usage" },
  ];

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-10">
      <article className="min-w-0">
        <Breadcrumb className="mb-4">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="/docs">Docs</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink href="/docs/components">Components</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{item.name}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <header className="mb-8">
          <h1 className="text-4xl font-semibold tracking-tight">{item.name}</h1>
          <p className="mt-3 text-lg text-muted-foreground">
            {item.description}
          </p>
        </header>

        <ComponentPreview code={source || usage} fileName={`${params.slug}-demo.tsx`}>
          <Demo />
        </ComponentPreview>

        <section className="mt-12 scroll-mt-24" id="installation">
          <h2 className="text-2xl font-semibold tracking-tight">Installation</h2>
          <p className="mt-3 text-muted-foreground">
            {installCmd
              ? "Install the required dependencies, then copy the component into your project."
              : "Copy the component source into your project under "}
            {installCmd ? null : (
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm">
                components/ui/{params.slug}.tsx
              </code>
            )}
            {installCmd ? null : "."}
          </p>
          <div className="mt-4 space-y-3">
            {installCmd ? (
              <CodeBlock code={installCmd} language="bash" />
            ) : null}
            <CodeBlock
              code={`# Add via the Grovia CLI\nnpx shadcn@latest add ${params.slug}`}
              language="bash"
            />
          </div>
        </section>

        <section className="mt-12 scroll-mt-24" id="usage">
          <h2 className="text-2xl font-semibold tracking-tight">Usage</h2>
          <div className="mt-4 space-y-3">
            <CodeBlock code={usage} />
            <p className="text-sm text-muted-foreground">
              See the full, runnable example in the{" "}
              <span className="font-medium text-foreground">Code</span> tab of the
              preview above.
            </p>
          </div>
        </section>

        {/* Prev / next pager */}
        <nav className="mt-14 flex items-center justify-between border-t border-border pt-6">
          {prev ? (
            <Link
              href={`/docs/components/${prev.slug}`}
              className="group inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium shadow-soft transition-colors hover:bg-accent"
            >
              <ChevronLeft className="size-4 text-muted-foreground" />
              {prev.name}
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link
              href={`/docs/components/${next.slug}`}
              className="group inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium shadow-soft transition-colors hover:bg-accent"
            >
              {next.name}
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      </article>

      <aside className="hidden xl:block">
        <Toc items={toc} />
      </aside>
    </div>
  );
}
