import { CodeBlock } from "@/components/docs/code-block";
import { Toc } from "@/components/docs/toc";

export const metadata = { title: "Dark mode" };

export default function DarkModePage() {
  const toc = [
    { title: "Provider", href: "#provider" },
    { title: "Toggle", href: "#toggle" },
  ];

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-10">
      <article className="min-w-0">
        <h1 className="text-4xl font-semibold tracking-tight">Dark mode</h1>
        <p className="mt-3 text-lg text-muted-foreground">
          Grovia ships a warm charcoal dark theme. Wire it up with{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm">
            next-themes
          </code>
          .
        </p>

        <section id="provider" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">Provider</h2>
          <p className="mt-3 text-muted-foreground">
            Wrap your app with the theme provider in the root layout.
          </p>
          <div className="mt-4">
            <CodeBlock
              fileName="app/layout.tsx"
              code={`import { ThemeProvider } from "@/components/theme-provider"

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}`}
            />
          </div>
        </section>

        <section id="toggle" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">Toggle</h2>
          <p className="mt-3 text-muted-foreground">
            Flip themes with a Button and the{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm">
              useTheme
            </code>{" "}
            hook.
          </p>
          <div className="mt-4">
            <CodeBlock
              code={`"use client"

import { useTheme } from "next-themes"
import { Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"

export function ModeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="size-4 dark:hidden" />
      <Moon className="hidden size-4 dark:block" />
    </Button>
  )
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
