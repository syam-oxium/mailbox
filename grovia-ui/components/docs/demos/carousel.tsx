"use client";

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";

interface Slide {
  title: string;
  description: string;
  className: string;
}

const slides: ReadonlyArray<Slide> = [
  {
    title: "Calm Mornings",
    description: "Start your day with a gentle, focused routine.",
    className: "bg-rose-100 text-rose-900",
  },
  {
    title: "Fresh Ideas",
    description: "Capture inspiration the moment it strikes.",
    className: "bg-sky-100 text-sky-900",
  },
  {
    title: "Steady Progress",
    description: "Small steps every day add up to big wins.",
    className: "bg-emerald-100 text-emerald-900",
  },
  {
    title: "Sweet Rewards",
    description: "Celebrate the milestones that matter most.",
    className: "bg-amber-100 text-amber-900",
  },
];

export default function CarouselDemo() {
  return (
    <Carousel
      opts={{ loop: true }}
      className="w-full max-w-xs"
      aria-label="Featured highlights"
    >
      <CarouselContent>
        {slides.map((slide) => (
          <CarouselItem key={slide.title}>
            <div
              className={`flex aspect-square flex-col items-center justify-center gap-2 rounded-xl p-6 text-center ${slide.className}`}
            >
              <h3 className="text-xl font-semibold">{slide.title}</h3>
              <p className="text-sm opacity-90">{slide.description}</p>
            </div>
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  );
}
