import {
  Activity,
  Box,
  Hexagon,
  Layers,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

interface BrandLogo {
  name: string;
  icon: LucideIcon;
}

const LOGOS: ReadonlyArray<BrandLogo> = [
  { name: "Pluto Inc", icon: Box },
  { name: "VitaHealth", icon: Activity },
  { name: "BoxMedia", icon: Layers },
  { name: "NovaTech", icon: Hexagon },
  { name: "Grovia", icon: Sparkles },
];

interface LogoItemProps {
  logo: BrandLogo;
  ariaHidden?: boolean;
}

function LogoItem({ logo, ariaHidden = false }: LogoItemProps) {
  const Icon = logo.icon;
  return (
    <div
      className="flex shrink-0 items-center gap-2.5 px-2"
      aria-hidden={ariaHidden || undefined}
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-muted-foreground shadow-soft">
        <Icon className="size-[18px]" strokeWidth={2} />
      </span>
      <span className="whitespace-nowrap text-base font-semibold tracking-tight text-muted-foreground">
        {logo.name}
      </span>
    </div>
  );
}

export function LogoCloud() {
  return (
    <section className="w-full bg-background py-12 sm:py-16">
      <div className="mx-auto max-w-6xl px-6">
        <p className="text-center text-sm font-medium uppercase tracking-[0.18em] text-muted-foreground/80">
          Trusted by teams building with Grovia
        </p>

        {/* Static, wrapping grid for small screens and reduced-motion users */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-6 opacity-60 sm:gap-x-12 md:hidden">
          {LOGOS.map((logo) => (
            <LogoItem key={logo.name} logo={logo} />
          ))}
        </div>

        {/* Marquee row for md+ screens */}
        <div
          className={cn(
            "group relative mt-8 hidden overflow-hidden opacity-60 md:block",
            "[mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
          )}
        >
          <div className="flex w-max animate-marquee items-center gap-x-12 lg:gap-x-16 motion-reduce:animate-none motion-reduce:justify-center motion-reduce:gap-x-12 group-hover:[animation-play-state:paused]">
            {LOGOS.map((logo) => (
              <LogoItem key={`a-${logo.name}`} logo={logo} />
            ))}
            {LOGOS.map((logo) => (
              <LogoItem key={`b-${logo.name}`} logo={logo} ariaHidden />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
