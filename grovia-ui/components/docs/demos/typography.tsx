"use client";

import {
  TypographyBlockquote,
  TypographyH3,
  TypographyInlineCode,
  TypographyMuted,
  TypographyP,
} from "@/components/ui/typography";

export default function TypographyDemo() {
  return (
    <div className="w-full max-w-md text-left">
      <TypographyH3>Designing with Grovia</TypographyH3>
      <TypographyP>
        Grovia ships a small, opinionated set of typographic primitives so your
        docs and marketing pages stay consistent without reaching for custom CSS
        on every heading and paragraph.
      </TypographyP>
      <TypographyBlockquote>
        &ldquo;Good typography is invisible. Great typography you only notice
        when it&rsquo;s missing.&rdquo;
      </TypographyBlockquote>
      <TypographyP>
        Drop an{" "}
        <TypographyInlineCode>{`<TypographyInlineCode>`}</TypographyInlineCode>{" "}
        anywhere you need to highlight an API name or a value inline.
      </TypographyP>
      <TypographyMuted>Last updated 2 days ago by the Grovia team.</TypographyMuted>
    </div>
  );
}
