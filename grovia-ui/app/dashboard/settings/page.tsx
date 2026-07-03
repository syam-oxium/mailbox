"use client";

import * as React from "react";
import {
  User2,
  ShieldCheck,
  Bell,
  Palette,
  Camera,
  Mail,
  Smartphone,
  CalendarClock,
  Megaphone,
  Trash2,
  Check,
  Sun,
  Moon,
  Laptop,
} from "lucide-react";

import { DashboardHeader } from "@/components/app/dashboard-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

type ThemeOption = "light" | "dark" | "system";

type NavItem = {
  value: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

type NotificationKey = "email" | "push" | "digest" | "product";

interface NotificationSetting {
  key: NotificationKey;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultOn: boolean;
}

const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { value: "profile", label: "Profile", icon: User2 },
  { value: "account", label: "Account", icon: ShieldCheck },
  { value: "notifications", label: "Notifications", icon: Bell },
  { value: "appearance", label: "Appearance", icon: Palette },
];

const NOTIFICATION_SETTINGS: ReadonlyArray<NotificationSetting> = [
  {
    key: "email",
    title: "Email notifications",
    description: "Receive updates about activity on your workspace via email.",
    icon: Mail,
    defaultOn: true,
  },
  {
    key: "push",
    title: "Push notifications",
    description: "Get real-time alerts pushed straight to your devices.",
    icon: Smartphone,
    defaultOn: true,
  },
  {
    key: "digest",
    title: "Weekly digest",
    description: "A Monday-morning summary of what moved last week.",
    icon: CalendarClock,
    defaultOn: false,
  },
  {
    key: "product",
    title: "Product announcements",
    description: "Hear first about new Grovia features and improvements.",
    icon: Megaphone,
    defaultOn: false,
  },
];

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemeOption;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    value: "light",
    label: "Light",
    description: "Bright warm cream surface.",
    icon: Sun,
  },
  {
    value: "dark",
    label: "Dark",
    description: "Easy on the eyes at night.",
    icon: Moon,
  },
  {
    value: "system",
    label: "System",
    description: "Match your device setting.",
    icon: Laptop,
  },
];

export default function SettingsPage() {
  const [notifications, setNotifications] = React.useState<
    Record<NotificationKey, boolean>
  >({
    email: true,
    push: true,
    digest: false,
    product: false,
  });
  const [theme, setTheme] = React.useState<ThemeOption>("light");
  const [font, setFont] = React.useState<string>("inter");
  const [density, setDensity] = React.useState<string>("comfortable");
  const [reducedMotion, setReducedMotion] = React.useState<boolean>(false);
  const [highContrast, setHighContrast] = React.useState<boolean>(false);

  const toggleNotification = (key: NotificationKey, value: boolean) => {
    setNotifications((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <>
      <DashboardHeader section="Settings" />

      <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
        {/* Page heading */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                Settings
              </h1>
              <Badge variant="highlight">Workspace</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Manage your profile, account security, notifications, and how
              Grovia looks.
            </p>
          </div>
          <Badge variant="success" className="w-fit">
            <Check className="size-3" />
            All changes saved
          </Badge>
        </div>

        <Tabs defaultValue="profile" className="flex flex-1 flex-col gap-6">
          <TabsList className="h-auto w-full flex-wrap gap-1 rounded-2xl p-1.5 sm:w-fit">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <TabsTrigger
                  key={item.value}
                  value={item.value}
                  className="flex-1 sm:flex-none"
                >
                  <Icon className="size-4" />
                  {item.label}
                </TabsTrigger>
              );
            })}
          </TabsList>

          {/* ---------------- PROFILE ---------------- */}
          <TabsContent value="profile" className="mt-0 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Profile</CardTitle>
                <CardDescription>
                  This information is visible to your teammates across the
                  workspace.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <Avatar className="size-20 border border-border shadow-soft">
                    <AvatarImage src="" alt="Mia Johnson" />
                    <AvatarFallback className="bg-chart-1 text-lg text-white">
                      MJ
                    </AvatarFallback>
                  </Avatar>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" type="button">
                        <Camera className="size-4" />
                        Change photo
                      </Button>
                      <Button variant="ghost" size="sm" type="button">
                        Remove
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      JPG, PNG or GIF. Recommended 400&times;400px, max 2MB.
                    </p>
                  </div>
                </div>

                <Separator />

                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="full-name">Full name</Label>
                    <Input
                      id="full-name"
                      defaultValue="Mia Johnson"
                      placeholder="Your name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      defaultValue="miajohnson"
                      placeholder="username"
                    />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      defaultValue="mia.johnson@grovia.app"
                      placeholder="you@example.com"
                    />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="bio">Bio</Label>
                    <Textarea
                      id="bio"
                      rows={4}
                      defaultValue="Product designer crafting calm, warm interfaces. Coffee, plants, and tidy design systems."
                      placeholder="Tell your team a little about yourself"
                    />
                    <p className="text-xs text-muted-foreground">
                      Brief description for your profile. Max 240 characters.
                    </p>
                  </div>
                </div>
              </CardContent>
              <CardFooter className="justify-end gap-2 border-t border-border/60 pt-6">
                <Button variant="ghost" type="button">
                  Cancel
                </Button>
                <Button type="button">Save changes</Button>
              </CardFooter>
            </Card>
          </TabsContent>

          {/* ---------------- ACCOUNT ---------------- */}
          <TabsContent value="account" className="mt-0 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Account security</CardTitle>
                <CardDescription>
                  Update your password and manage how you sign in.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="current-password">Current password</Label>
                    <Input
                      id="current-password"
                      type="password"
                      placeholder="••••••••"
                    />
                  </div>
                  <div className="hidden sm:block" aria-hidden="true" />
                  <div className="space-y-2">
                    <Label htmlFor="new-password">New password</Label>
                    <Input
                      id="new-password"
                      type="password"
                      placeholder="••••••••"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirm-password">Confirm password</Label>
                    <Input
                      id="confirm-password"
                      type="password"
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <Separator />

                <div className="flex flex-col gap-4 rounded-xl border border-border/60 bg-secondary/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">
                        Two-factor authentication
                      </p>
                      <Badge variant="sky">Recommended</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Add an extra layer of security to your account.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" type="button">
                    Enable 2FA
                  </Button>
                </div>
              </CardContent>
              <CardFooter className="justify-end gap-2 border-t border-border/60 pt-6">
                <Button variant="ghost" type="button">
                  Cancel
                </Button>
                <Button type="button">Update password</Button>
              </CardFooter>
            </Card>

            <Card className="border-destructive/30">
              <CardHeader>
                <CardTitle className="text-destructive">Danger zone</CardTitle>
                <CardDescription>
                  Irreversible actions. Please proceed with caution.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">Delete account</p>
                    <p className="text-sm text-muted-foreground">
                      Permanently remove your account and all associated data.
                    </p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive" size="sm" type="button">
                        <Trash2 className="size-4" />
                        Delete account
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Are you absolutely sure?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          This action cannot be undone. This will permanently
                          delete your account and remove all of your data from
                          our servers.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          className={cn(
                            "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          )}
                        >
                          Yes, delete my account
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------- NOTIFICATIONS ---------------- */}
          <TabsContent value="notifications" className="mt-0 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Notifications</CardTitle>
                <CardDescription>
                  Choose how and when Grovia keeps you in the loop.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1">
                {NOTIFICATION_SETTINGS.map((setting, index) => {
                  const Icon = setting.icon;
                  const inputId = `notify-${setting.key}`;
                  return (
                    <React.Fragment key={setting.key}>
                      {index > 0 && <Separator className="my-1" />}
                      <div className="flex items-start justify-between gap-4 py-3">
                        <div className="flex items-start gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-foreground">
                            <Icon className="size-4" />
                          </span>
                          <div className="space-y-1">
                            <Label
                              htmlFor={inputId}
                              className="cursor-pointer text-sm font-semibold"
                            >
                              {setting.title}
                            </Label>
                            <p className="text-sm text-muted-foreground">
                              {setting.description}
                            </p>
                          </div>
                        </div>
                        <Switch
                          id={inputId}
                          checked={notifications[setting.key]}
                          onCheckedChange={(value) =>
                            toggleNotification(setting.key, value)
                          }
                          aria-label={setting.title}
                        />
                      </div>
                    </React.Fragment>
                  );
                })}
              </CardContent>
              <CardFooter className="justify-end gap-2 border-t border-border/60 pt-6">
                <Button type="button">Save preferences</Button>
              </CardFooter>
            </Card>
          </TabsContent>

          {/* ---------------- APPEARANCE ---------------- */}
          <TabsContent value="appearance" className="mt-0 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Theme</CardTitle>
                <CardDescription>
                  Select how Grovia looks for you. Sync with your system or pick
                  a fixed theme.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RadioGroup
                  value={theme}
                  onValueChange={(value) => setTheme(value as ThemeOption)}
                  className="grid gap-4 sm:grid-cols-3"
                >
                  {THEME_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const id = `theme-${option.value}`;
                    const selected = theme === option.value;
                    return (
                      <Label
                        key={option.value}
                        htmlFor={id}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-soft transition-colors",
                          "hover:bg-accent",
                          selected && "border-primary ring-2 ring-primary/15"
                        )}
                      >
                        <RadioGroupItem
                          id={id}
                          value={option.value}
                          className="mt-0.5"
                        />
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Icon className="size-4" />
                            <span className="text-sm font-semibold">
                              {option.label}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {option.description}
                          </p>
                        </div>
                      </Label>
                    );
                  })}
                </RadioGroup>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Display</CardTitle>
                <CardDescription>
                  Fine-tune typography, density, and motion.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="font-select">Font family</Label>
                    <Select value={font} onValueChange={setFont}>
                      <SelectTrigger id="font-select">
                        <SelectValue placeholder="Select a font" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inter">Inter</SelectItem>
                        <SelectItem value="geist">Geist</SelectItem>
                        <SelectItem value="system">System UI</SelectItem>
                        <SelectItem value="serif">Source Serif</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="density-select">Interface density</Label>
                    <Select value={density} onValueChange={setDensity}>
                      <SelectTrigger id="density-select">
                        <SelectValue placeholder="Select density" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="compact">Compact</SelectItem>
                        <SelectItem value="comfortable">Comfortable</SelectItem>
                        <SelectItem value="spacious">Spacious</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <Separator />

                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-4 py-3">
                    <div className="space-y-1">
                      <Label
                        htmlFor="reduced-motion"
                        className="cursor-pointer text-sm font-semibold"
                      >
                        Reduce motion
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        Minimize animations and transitions across the app.
                      </p>
                    </div>
                    <Switch
                      id="reduced-motion"
                      checked={reducedMotion}
                      onCheckedChange={setReducedMotion}
                      aria-label="Reduce motion"
                    />
                  </div>

                  <Separator className="my-1" />

                  <div className="flex items-start justify-between gap-4 py-3">
                    <div className="space-y-1">
                      <Label
                        htmlFor="high-contrast"
                        className="cursor-pointer text-sm font-semibold"
                      >
                        High contrast
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        Increase contrast for better readability.
                      </p>
                    </div>
                    <Switch
                      id="high-contrast"
                      checked={highContrast}
                      onCheckedChange={setHighContrast}
                      aria-label="High contrast"
                    />
                  </div>
                </div>
              </CardContent>
              <CardFooter className="justify-end gap-2 border-t border-border/60 pt-6">
                <Button variant="ghost" type="button">
                  Reset to defaults
                </Button>
                <Button type="button">Save appearance</Button>
              </CardFooter>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
