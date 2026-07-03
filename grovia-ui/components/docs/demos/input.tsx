"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function InputDemo() {
  const [email, setEmail] = React.useState("");

  return (
    <div className="grid w-full max-w-sm gap-2">
      <Label htmlFor="demo-email">Email address</Label>
      <Input
        id="demo-email"
        type="email"
        placeholder="ava@grovia.dev"
        value={email}
        autoComplete="email"
        onChange={(event) => setEmail(event.target.value)}
      />
      <p className="text-xs text-muted-foreground">
        We&apos;ll send your sign-in link here.
      </p>
    </div>
  );
}
