"use client";

import * as React from "react";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export default function FieldDemo() {
  const [username, setUsername] = React.useState("grovia_dev");
  const [email, setEmail] = React.useState("not-an-email");

  const emailIsValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const emailError = email.length === 0
    ? "Email is required."
    : !emailIsValid
      ? "Enter a valid email address, e.g. you@example.com."
      : undefined;

  return (
    <div className="w-full max-w-sm">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="field-demo-username">Username</FieldLabel>
          <Input
            id="field-demo-username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="grovia_dev"
            autoComplete="username"
          />
          <FieldDescription>
            This is how teammates will find you in Grovia.
          </FieldDescription>
        </Field>

        <Field data-invalid={emailError ? true : undefined}>
          <FieldLabel htmlFor="field-demo-email">Email address</FieldLabel>
          <Input
            id="field-demo-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            aria-invalid={emailError ? true : undefined}
          />
          {emailError ? (
            <FieldError>{emailError}</FieldError>
          ) : (
            <FieldDescription>
              We will send account updates to this address.
            </FieldDescription>
          )}
        </Field>
      </FieldGroup>
    </div>
  );
}
