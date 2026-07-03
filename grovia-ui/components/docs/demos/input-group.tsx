"use client";

import * as React from "react";
import { Search, X } from "lucide-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";

export default function InputGroupDemo() {
  const [query, setQuery] = React.useState("");
  const [slug, setSlug] = React.useState("grovia-ui");

  return (
    <div className="w-full max-w-sm space-y-4">
      <InputGroup>
        <InputGroupAddon align="inline-start">
          <Search aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          placeholder="Search components..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search components"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            variant="ghost"
            size="icon-sm"
            aria-label="Clear search"
            onClick={() => setQuery("")}
          >
            <X aria-hidden="true" />
          </InputGroupButton>
          <InputGroupButton variant="default" size="sm">
            Search
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>

      <InputGroup>
        <InputGroupAddon align="inline-start">
          <InputGroupText>https://</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          placeholder="your-site"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          aria-label="Subdomain"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>.grovia.app</InputGroupText>
        </InputGroupAddon>
      </InputGroup>

      {/* Block addons: full-width bars above/below the control. */}
      <InputGroup align="block">
        <InputGroupAddon align="block-start">
          <InputGroupText>Description</InputGroupText>
        </InputGroupAddon>
        <InputGroupTextarea
          placeholder="Tell us about your project..."
          aria-label="Description"
        />
      </InputGroup>

      {/* Disabled state: container, addons and control all dim together. */}
      <InputGroup>
        <InputGroupAddon align="inline-start">
          <Search aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          placeholder="Search (disabled)"
          aria-label="Search disabled"
          disabled
        />
      </InputGroup>
    </div>
  );
}
