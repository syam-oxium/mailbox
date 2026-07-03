"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function TabsDemo() {
  const [name, setName] = React.useState("Ava Reynolds");
  const [username, setUsername] = React.useState("ava");
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");

  const handleAccountSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
  };

  const handlePasswordSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCurrentPassword("");
    setNewPassword("");
  };

  return (
    <Tabs defaultValue="account" className="w-full max-w-sm">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="account">Account</TabsTrigger>
        <TabsTrigger value="password">Password</TabsTrigger>
      </TabsList>

      <TabsContent value="account">
        <form
          onSubmit={handleAccountSubmit}
          className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-soft"
        >
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-foreground">Account</h3>
            <p className="text-sm text-muted-foreground">
              Update your profile details. Click save when you are done.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="tabs-name">Name</Label>
            <Input
              id="tabs-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="tabs-username">Username</Label>
            <Input
              id="tabs-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>

          <Button type="submit" className="w-full">
            Save changes
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="password">
        <form
          onSubmit={handlePasswordSubmit}
          className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-soft"
        >
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-foreground">Password</h3>
            <p className="text-sm text-muted-foreground">
              Choose a strong password to keep your account secure.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="tabs-current">Current password</Label>
            <Input
              id="tabs-current"
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="tabs-new">New password</Label>
            <Input
              id="tabs-new"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </div>

          <Button type="submit" className="w-full">
            Update password
          </Button>
        </form>
      </TabsContent>
    </Tabs>
  );
}
