"use client";

import * as React from "react";
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  ChevronDown,
  Info,
  Loader2,
  Sparkles,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { toast as sonnerToast } from "sonner";

import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ToastAction } from "@/components/ui/toast";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

type ButtonVariant =
  | "default"
  | "outline"
  | "secondary"
  | "ghost"
  | "link"
  | "highlight"
  | "destructive";

type ButtonSize = "sm" | "default" | "lg" | "xl" | "icon";

const BUTTON_VARIANTS: ReadonlyArray<{ value: ButtonVariant; label: string }> = [
  { value: "default", label: "Default" },
  { value: "outline", label: "Outline" },
  { value: "secondary", label: "Secondary" },
  { value: "ghost", label: "Ghost" },
  { value: "link", label: "Link" },
  { value: "highlight", label: "Highlight" },
  { value: "destructive", label: "Destructive" },
];

const BUTTON_SIZES: ReadonlyArray<{ value: ButtonSize; label: string }> = [
  { value: "sm", label: "sm" },
  { value: "default", label: "default" },
  { value: "lg", label: "lg" },
  { value: "xl", label: "xl" },
];

function fakeUpload(): Promise<{ name: string }> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (Math.random() > 0.15) {
        resolve({ name: "annual-report.pdf" });
      } else {
        reject(new Error("Upload failed"));
      }
    }, 1800);
  });
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
      {children}
    </p>
  );
}

export function FeedbackShowcase() {
  const { toast } = useToast();
  const [collapsibleOpen, setCollapsibleOpen] = React.useState(false);

  return (
    <section className="w-full bg-background px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-highlight px-3 py-1 text-xs font-semibold text-highlight-foreground">
              <Sparkles className="size-3.5" />
              Feedback &amp; status
            </div>
            <h2 className="text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
              Speak softly, signal clearly.
            </h2>
            <p className="text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Alerts, toasts, and disclosure built on Radix primitives and tuned
              to the warm Grovia palette — calm by default, loud only when it
              matters.
            </p>
          </div>
          <Button size="lg" className="self-start lg:self-auto">
            Get started
            <span className="ml-1 flex size-6 items-center justify-center rounded-full bg-primary-foreground">
              <ArrowRight className="size-3.5 text-primary" />
            </span>
          </Button>
        </div>

        {/* Grid */}
        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Alerts */}
          <Card className="shadow-float">
            <CardHeader>
              <CardTitle>Alerts</CardTitle>
              <CardDescription>
                Inline status banners in every semantic tone.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Alert>
                <Info />
                <AlertTitle>Heads up</AlertTitle>
                <AlertDescription>
                  Your workspace sync runs automatically every five minutes.
                </AlertDescription>
              </Alert>
              <Alert variant="success">
                <CheckCircle2 />
                <AlertTitle>Payment received</AlertTitle>
                <AlertDescription>
                  Invoice #4021 has been marked as paid.
                </AlertDescription>
              </Alert>
              <Alert variant="warning">
                <TriangleAlert />
                <AlertTitle>Storage almost full</AlertTitle>
                <AlertDescription>
                  You&apos;ve used 92% of your plan. Consider upgrading soon.
                </AlertDescription>
              </Alert>
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Connection lost</AlertTitle>
                <AlertDescription>
                  We couldn&apos;t reach the server. Retrying shortly.
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>

          {/* Toasts */}
          <Card className="shadow-float">
            <CardHeader>
              <CardTitle>Toasts</CardTitle>
              <CardDescription>
                Transient notifications via the toast hook and Sonner.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <SectionLabel>useToast()</SectionLabel>
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      toast({
                        title: "Saved",
                        description: "Your changes are live.",
                      })
                    }
                  >
                    <CheckCircle2 className="text-success" />
                    Success
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      toast({
                        variant: "destructive",
                        title: "Something went wrong",
                        description: "We could not save your changes.",
                      })
                    }
                  >
                    <XCircle />
                    Error
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      toast({
                        title: "Item archived",
                        description: "Moved to the archive folder.",
                        action: (
                          <ToastAction altText="Undo archive">Undo</ToastAction>
                        ),
                      })
                    }
                  >
                    <BellRing />
                    With action
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                <SectionLabel>Sonner</SectionLabel>
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      sonnerToast("New comment", {
                        description: "Priya mentioned you in “Roadmap”.",
                      })
                    }
                  >
                    Default
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      sonnerToast.success("Profile updated", {
                        description: "Your details look great.",
                      })
                    }
                  >
                    Success
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      sonnerToast.promise(fakeUpload(), {
                        loading: "Uploading file…",
                        success: (data) => `${data.name} uploaded`,
                        error: "Upload failed — try again",
                      })
                    }
                  >
                    Promise
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Collapsible */}
          <Card className="shadow-float">
            <CardHeader>
              <CardTitle>Collapsible</CardTitle>
              <CardDescription>
                Progressive disclosure with smooth Radix animation.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Collapsible
                open={collapsibleOpen}
                onOpenChange={setCollapsibleOpen}
                className="rounded-xl border border-border/60 bg-secondary/40 p-2"
              >
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <span>What&apos;s included in the Pro plan?</span>
                    <ChevronDown
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                        collapsibleOpen && "rotate-180"
                      )}
                    />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="space-y-2 px-3 pb-2 pt-3 text-sm text-muted-foreground">
                    {[
                      "Unlimited projects and collaborators",
                      "Priority support within 4 hours",
                      "Advanced analytics and exports",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>

          {/* Button gallery */}
          <Card className="shadow-float">
            <CardHeader>
              <CardTitle>Buttons</CardTitle>
              <CardDescription>
                Every variant and size, from quiet links to bold pills.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <SectionLabel>Variants</SectionLabel>
                <div className="flex flex-wrap items-center gap-2.5">
                  {BUTTON_VARIANTS.map(({ value, label }) => (
                    <Button key={value} variant={value} size="sm">
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <SectionLabel>Sizes</SectionLabel>
                <div className="flex flex-wrap items-center gap-2.5">
                  {BUTTON_SIZES.map(({ value, label }) => (
                    <Button key={value} size={value}>
                      {label}
                    </Button>
                  ))}
                  <Button size="icon" aria-label="Notifications">
                    <BellRing />
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                <SectionLabel>States</SectionLabel>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button size="sm" disabled>
                    Disabled
                  </Button>
                  <Button size="sm" variant="outline" disabled>
                    <Loader2 className="animate-spin" />
                    Loading
                  </Button>
                  <Button size="sm" variant="highlight">
                    <Sparkles />
                    Highlight
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
