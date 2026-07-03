import { CodeBlock } from "@/components/docs/code-block";
import { Toc } from "@/components/docs/toc";

export const metadata = { title: "Theming" };

const tokens: [string, string, string][] = [
  ["--background", "warm cream", "page canvas"],
  ["--card", "white", "floating surfaces"],
  ["--foreground", "near-black", "text & headings"],
  ["--muted-foreground", "warm gray", "secondary text"],
  ["--primary", "black", "pill buttons, active states"],
  ["--secondary", "warm light gray", "input fills, pill bars"],
  ["--highlight", "soft yellow", "brand accent"],
  ["--border", "warm light gray", "borders & dividers"],
  ["--chart-1…5", "pastels", "data visualization"],
];

export default function ThemingPage() {
  const toc = [
    { title: "CSS variables", href: "#variables" },
    { title: "Token reference", href: "#reference" },
  ];

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-10">
      <article className="min-w-0">
        <h1 className="text-4xl font-semibold tracking-tight">Theming</h1>
        <p className="mt-3 text-lg text-muted-foreground">
          Grovia is themed entirely through CSS variables exposed to Tailwind.
          Change a token once and the whole system re-skins.
        </p>

        <section id="variables" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">CSS variables</h2>
          <p className="mt-3 text-muted-foreground">
            Tokens are defined as HSL channels in your global stylesheet.
          </p>
          <div className="mt-4">
            <CodeBlock
              fileName="app/globals.css"
              code={`:root {
  --background: 43 30% 94%;
  --foreground: 30 8% 11%;
  --card: 0 0% 100%;
  --primary: 30 8% 9%;
  --primary-foreground: 40 30% 97%;
  --secondary: 42 20% 90%;
  --muted-foreground: 35 6% 42%;
  --highlight: 50 92% 76%;
  --border: 40 16% 85%;
  --ring: 30 8% 9%;
  --radius: 0.875rem;
}`}
            />
          </div>
        </section>

        <section id="reference" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl font-semibold tracking-tight">
            Token reference
          </h2>
          <div className="mt-4 overflow-hidden rounded-xl border border-border/60">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Token</th>
                  <th className="px-4 py-2.5 font-medium">Value</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map(([t, v, r]) => (
                  <tr key={t} className="border-t border-border/60">
                    <td className="px-4 py-2.5 font-mono text-[13px]">{t}</td>
                    <td className="px-4 py-2.5">{v}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{r}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </article>

      <aside className="hidden xl:block">
        <Toc items={toc} />
      </aside>
    </div>
  );
}
