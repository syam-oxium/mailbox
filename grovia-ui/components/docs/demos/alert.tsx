"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function AlertDemo() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <Alert>
        <CircleCheck />
        <AlertTitle>Changes saved</AlertTitle>
        <AlertDescription>
          Your profile has been updated. It may take a few minutes to appear
          everywhere.
        </AlertDescription>
      </Alert>

      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>Payment failed</AlertTitle>
        <AlertDescription>
          We couldn&apos;t process your card. Please update your billing details
          and try again.
        </AlertDescription>
      </Alert>
    </div>
  );
}
