"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function CardDemo() {
  const [email, setEmail] = React.useState("");
  const [subscribed, setSubscribed] = React.useState(false);

  const handleSubscribe = () => {
    if (email.trim().length === 0) {
      return;
    }
    setSubscribed(true);
  };

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Join the newsletter</CardTitle>
        <CardDescription>
          Get product updates and release notes delivered to your inbox.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {subscribed ? (
          <p className="text-sm text-muted-foreground">
            Thanks for subscribing! Confirmation sent to{" "}
            <span className="font-medium text-foreground">{email}</span>.
          </p>
        ) : (
          <div className="flex flex-col space-y-2">
            <Label htmlFor="newsletter-email">Email address</Label>
            <Input
              id="newsletter-email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
        )}
      </CardContent>
      <CardFooter>
        <Button
          className="w-full"
          onClick={handleSubscribe}
          disabled={subscribed}
        >
          {subscribed ? "Subscribed" : "Subscribe"}
        </Button>
      </CardFooter>
    </Card>
  );
}
