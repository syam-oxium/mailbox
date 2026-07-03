import type { Metadata } from "next";

import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FormsShowcase } from "@/components/gallery/forms-showcase";
import { OverlaysShowcase } from "@/components/gallery/overlays-showcase";
import { DataShowcase } from "@/components/gallery/data-showcase";
import { FeedbackShowcase } from "@/components/gallery/feedback-showcase";
import { MoreShowcase } from "@/components/gallery/more-showcase";
import { ChatShowcase } from "@/components/gallery/chat-showcase";

export const metadata: Metadata = {
  title: "Components — Grovia UI",
  description:
    "The complete Grovia UI component gallery: forms, overlays, data display and feedback components.",
};

export default function ComponentsPage() {
  return (
    <div className="relative min-h-screen bg-background bg-paper">
      <SiteHeader />

      <main className="container pb-24 pt-28 sm:pt-32">
        <header className="mx-auto max-w-2xl text-center">
          <Badge variant="highlight" className="mb-5">
            Component gallery
          </Badge>
          <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
            The complete Grovia toolkit
          </h1>
          <p className="mt-4 text-balance text-muted-foreground sm:text-lg">
            Every component, live and interactive — themed in the warm Grovia
            design language. Built on Radix UI, Tailwind CSS and the shadcn
            architecture.
          </p>
        </header>

        <Tabs defaultValue="forms" className="mt-12">
          <div className="flex justify-center">
            <TabsList className="flex-wrap">
              <TabsTrigger value="forms">Forms &amp; inputs</TabsTrigger>
              <TabsTrigger value="overlays">Overlays</TabsTrigger>
              <TabsTrigger value="data">Data display</TabsTrigger>
              <TabsTrigger value="feedback">Feedback</TabsTrigger>
              <TabsTrigger value="more">More</TabsTrigger>
              <TabsTrigger value="chat">Chat</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="forms" className="mt-10 focus-visible:outline-none">
            <FormsShowcase />
          </TabsContent>
          <TabsContent value="overlays" className="mt-10 focus-visible:outline-none">
            <OverlaysShowcase />
          </TabsContent>
          <TabsContent value="data" className="mt-10 focus-visible:outline-none">
            <DataShowcase />
          </TabsContent>
          <TabsContent value="feedback" className="mt-10 focus-visible:outline-none">
            <FeedbackShowcase />
          </TabsContent>
          <TabsContent value="more" className="mt-10 focus-visible:outline-none">
            <MoreShowcase />
          </TabsContent>
          <TabsContent value="chat" className="mt-10 focus-visible:outline-none">
            <ChatShowcase />
          </TabsContent>
        </Tabs>
      </main>

      <SiteFooter />
    </div>
  );
}
