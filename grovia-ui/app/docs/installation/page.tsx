import { CodeBlock } from "@/components/docs/code-block";
import { Toc } from "@/components/docs/toc";

export const metadata = { title: "Installation" };

export default function InstallationPage() {
  const toc = [
    { title: "Create a project", href: "#create" },
    { title: "Install dependencies", href: "#deps" },
    { title: "Configure Tailwind", href: "#tailwind" },
    { title: "Add the cn helper", href: "#cn" },
  ];

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-10">
      <article className="min-w-0">
        <h1 className="text-4xl font-semibold tracking-tight">Installation</h1>
        <p className="mt-3 text-lg text-muted-foreground">
          Set up Grovia UI in a Next.js project in a few steps.
        </p>

        <section id="create" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">
            Create a project
          </h2>
          <p className="mt-3 text-muted-foreground">
            Start with a Next.js App Router project.
          </p>
          <div className="mt-4">
            <CodeBlock code={`npx create-next-app@latest my-app --typescript --tailwind --app`} language="bash" />
          </div>
        </section>

        <section id="deps" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">
            Install dependencies
          </h2>
          <p className="mt-3 text-muted-foreground">
            Grovia builds on Radix UI, CVA and a few utilities.
          </p>
          <div className="mt-4">
            <CodeBlock
              code={`npm install class-variance-authority clsx tailwind-merge tailwindcss-animate lucide-react next-themes`}
              language="bash"
            />
          </div>
        </section>

        <section id="tailwind" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">
            Configure Tailwind
          </h2>
          <p className="mt-3 text-muted-foreground">
            Add the Grovia design tokens to your{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm">
              globals.css
            </code>{" "}
            and enable the animate plugin in{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm">
              tailwind.config.ts
            </code>
            . See the{" "}
            <a href="/docs/theming" className="font-medium text-foreground underline underline-offset-4">
              Theming
            </a>{" "}
            page for the full token set.
          </p>
        </section>

        <section id="cn" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">
            Add the cn helper
          </h2>
          <p className="mt-3 text-muted-foreground">
            Every component uses a small class-merging utility.
          </p>
          <div className="mt-4">
            <CodeBlock
              fileName="lib/utils.ts"
              code={`import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}`}
            />
          </div>
        </section>
      </article>

      <aside className="hidden xl:block">
        <Toc items={toc} />
      </aside>
    </div>
  );
}
