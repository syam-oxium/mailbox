"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { format } from "date-fns";
import {
  ArrowRight,
  Bold,
  Calendar as CalendarIcon,
  Check,
  ChevronsUpDown,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from "lucide-react";

import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Calendar } from "@/components/ui/calendar";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

interface ShowcaseTileProps {
  title: string;
  description: string;
  children: React.ReactNode;
  className?: string;
}

function ShowcaseTile({
  title,
  description,
  children,
  className,
}: ShowcaseTileProps) {
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {children}
      </CardContent>
    </Card>
  );
}

const FRAMEWORKS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "next.js", label: "Next.js" },
  { value: "sveltekit", label: "SvelteKit" },
  { value: "nuxt", label: "Nuxt" },
  { value: "remix", label: "Remix" },
  { value: "astro", label: "Astro" },
];

const profileSchema = z.object({
  username: z
    .string()
    .min(2, { message: "Username must be at least 2 characters." })
    .max(24, { message: "Username must be 24 characters or fewer." }),
  email: z.string().email({ message: "Enter a valid email address." }),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export function FormsShowcase() {
  // Select
  const [plan, setPlan] = React.useState<string>("");

  // Checkbox
  const [acceptTerms, setAcceptTerms] = React.useState<boolean>(true);

  // RadioGroup
  const [billing, setBilling] = React.useState<string>("monthly");

  // Switch
  const [notifications, setNotifications] = React.useState<boolean>(true);

  // Slider
  const [budget, setBudget] = React.useState<number[]>([48]);

  // InputOTP
  const [otp, setOtp] = React.useState<string>("");

  // Combobox
  const [comboOpen, setComboOpen] = React.useState<boolean>(false);
  const [framework, setFramework] = React.useState<string>("");

  // Calendar / date picker
  const [date, setDate] = React.useState<Date | undefined>(undefined);

  // Toggle
  const [pinned, setPinned] = React.useState<boolean>(false);

  // ToggleGroup
  const [formatting, setFormatting] = React.useState<string[]>(["bold"]);
  const [align, setAlign] = React.useState<string>("left");

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { username: "", email: "" },
    mode: "onTouched",
  });

  const [submitted, setSubmitted] = React.useState<ProfileFormValues | null>(
    null
  );

  function onSubmit(values: ProfileFormValues) {
    setSubmitted(values);
  }

  return (
    <section className="bg-background py-20 sm:py-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center rounded-full bg-highlight px-4 py-1.5 text-sm font-medium text-highlight-foreground shadow-soft">
            Form components
          </span>
          <h2 className="mt-6 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Inputs that feel effortless
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Every field, control, and validator in the Grovia system — live,
            accessible, and ready to drop into your next form.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {/* Input + Label */}
          <ShowcaseTile
            title="Input"
            description="Labeled text fields with the soft cream fill."
          >
            <div className="space-y-2">
              <Label htmlFor="showcase-name">Full name</Label>
              <Input
                id="showcase-name"
                placeholder="Ada Lovelace"
                autoComplete="name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="showcase-work-email">Work email</Label>
              <Input
                id="showcase-work-email"
                type="email"
                placeholder="ada@grovia.dev"
                autoComplete="email"
              />
            </div>
          </ShowcaseTile>

          {/* Textarea */}
          <ShowcaseTile
            title="Textarea"
            description="Multi-line input for longer messages."
          >
            <div className="space-y-2">
              <Label htmlFor="showcase-bio">About you</Label>
              <Textarea
                id="showcase-bio"
                rows={5}
                placeholder="Tell us a little about what you're building…"
              />
            </div>
          </ShowcaseTile>

          {/* Select */}
          <ShowcaseTile
            title="Select"
            description="A Radix-powered dropdown of options."
          >
            <div className="space-y-2">
              <Label htmlFor="showcase-plan">Subscription plan</Label>
              <Select value={plan} onValueChange={setPlan}>
                <SelectTrigger id="showcase-plan">
                  <SelectValue placeholder="Choose a plan" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hobby">Hobby</SelectItem>
                  <SelectItem value="pro">Pro</SelectItem>
                  <SelectItem value="team">Team</SelectItem>
                  <SelectItem value="enterprise">Enterprise</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                {plan
                  ? `Selected: ${plan}`
                  : "No plan selected yet."}
              </p>
            </div>
          </ShowcaseTile>

          {/* Checkbox */}
          <ShowcaseTile
            title="Checkbox"
            description="A single control with an associated label."
          >
            <div className="flex items-start gap-3 rounded-lg bg-secondary/50 p-4">
              <Checkbox
                id="showcase-terms"
                checked={acceptTerms}
                onCheckedChange={(value) => setAcceptTerms(value === true)}
                className="mt-0.5"
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="showcase-terms">
                  Accept terms and conditions
                </Label>
                <p className="text-sm text-muted-foreground">
                  You agree to our Terms of Service and Privacy Policy.
                </p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Status: {acceptTerms ? "Accepted" : "Not accepted"}
            </p>
          </ShowcaseTile>

          {/* RadioGroup */}
          <ShowcaseTile
            title="Radio group"
            description="Pick exactly one billing cadence."
          >
            <RadioGroup value={billing} onValueChange={setBilling}>
              <div className="flex items-center gap-3 rounded-lg bg-secondary/50 px-4 py-3">
                <RadioGroupItem value="monthly" id="billing-monthly" />
                <Label htmlFor="billing-monthly" className="font-normal">
                  Monthly &mdash; $12 / mo
                </Label>
              </div>
              <div className="flex items-center gap-3 rounded-lg bg-secondary/50 px-4 py-3">
                <RadioGroupItem value="yearly" id="billing-yearly" />
                <Label htmlFor="billing-yearly" className="font-normal">
                  Yearly &mdash; $120 / yr
                </Label>
              </div>
              <div className="flex items-center gap-3 rounded-lg bg-secondary/50 px-4 py-3">
                <RadioGroupItem value="lifetime" id="billing-lifetime" />
                <Label htmlFor="billing-lifetime" className="font-normal">
                  Lifetime &mdash; $480 once
                </Label>
              </div>
            </RadioGroup>
          </ShowcaseTile>

          {/* Switch */}
          <ShowcaseTile
            title="Switch"
            description="Toggle a boolean preference on or off."
          >
            <div className="flex items-center justify-between rounded-lg bg-secondary/50 px-4 py-4">
              <div className="space-y-1">
                <Label htmlFor="showcase-notify">Email notifications</Label>
                <p className="text-sm text-muted-foreground">
                  Receive product updates and tips.
                </p>
              </div>
              <Switch
                id="showcase-notify"
                checked={notifications}
                onCheckedChange={setNotifications}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Notifications are {notifications ? "on" : "off"}.
            </p>
          </ShowcaseTile>

          {/* Slider */}
          <ShowcaseTile
            title="Slider"
            description="Drag to set a value within a range."
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label htmlFor="showcase-budget">Monthly budget</Label>
                <span className="rounded-full bg-highlight px-3 py-1 text-sm font-semibold text-highlight-foreground">
                  ${budget[0]}k
                </span>
              </div>
              <Slider
                id="showcase-budget"
                value={budget}
                onValueChange={setBudget}
                min={0}
                max={100}
                step={1}
                aria-label="Monthly budget"
              />
            </div>
          </ShowcaseTile>

          {/* InputOTP */}
          <ShowcaseTile
            title="Input OTP"
            description="One-time passcode with separated slots."
          >
            <div className="space-y-3">
              <Label htmlFor="showcase-otp">Verification code</Label>
              <InputOTP
                id="showcase-otp"
                maxLength={6}
                value={otp}
                onChange={setOtp}
              >
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                </InputOTPGroup>
                <InputOTPSeparator />
                <InputOTPGroup>
                  <InputOTPSlot index={3} />
                  <InputOTPSlot index={4} />
                  <InputOTPSlot index={5} />
                </InputOTPGroup>
              </InputOTP>
              <p className="text-sm text-muted-foreground">
                {otp.length === 6
                  ? "Code complete."
                  : `${otp.length}/6 digits entered.`}
              </p>
            </div>
          </ShowcaseTile>

          {/* Combobox (Popover + Command) */}
          <ShowcaseTile
            title="Combobox"
            description="Searchable select built from Popover + Command."
          >
            <div className="space-y-2">
              <Label id="combo-label">Favorite framework</Label>
              <Popover open={comboOpen} onOpenChange={setComboOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={comboOpen}
                    aria-labelledby="combo-label"
                    className="h-11 w-full justify-between rounded-[12px] bg-secondary/60 px-4 font-normal text-foreground shadow-sm hover:bg-card"
                  >
                    {framework
                      ? FRAMEWORKS.find((f) => f.value === framework)?.label
                      : "Select framework…"}
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 text-muted-foreground opacity-80" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-[--radix-popover-trigger-width] p-0"
                  align="start"
                >
                  <Command>
                    <CommandInput placeholder="Search framework…" />
                    <CommandList>
                      <CommandEmpty>No framework found.</CommandEmpty>
                      <CommandGroup>
                        {FRAMEWORKS.map((f) => (
                          <CommandItem
                            key={f.value}
                            value={f.value}
                            onSelect={(currentValue) => {
                              setFramework(
                                currentValue === framework ? "" : currentValue
                              );
                              setComboOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 size-4",
                                framework === f.value
                                  ? "opacity-100"
                                  : "opacity-0"
                              )}
                            />
                            {f.label}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
          </ShowcaseTile>

          {/* Date picker (Calendar + Popover) */}
          <ShowcaseTile
            title="Date picker"
            description="A Calendar nestled inside a Popover."
          >
            <div className="space-y-2">
              <Label id="date-label">Launch date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    aria-labelledby="date-label"
                    className={cn(
                      "h-11 w-full justify-start rounded-[12px] bg-secondary/60 px-4 font-normal shadow-sm hover:bg-card",
                      !date && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 size-4 text-muted-foreground" />
                    {date ? format(date, "PPP") : "Pick a date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={date}
                    onSelect={setDate}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          </ShowcaseTile>

          {/* Toggle + ToggleGroup */}
          <ShowcaseTile
            title="Toggle &amp; toggle group"
            description="Single toggles and grouped formatting controls."
          >
            <div className="space-y-2">
              <Label>Pin to top</Label>
              <Toggle
                pressed={pinned}
                onPressedChange={setPinned}
                aria-label="Pin to top"
                className="w-fit"
              >
                <Bold className="size-4" />
                {pinned ? "Pinned" : "Pin"}
              </Toggle>
            </div>

            <div className="space-y-2">
              <Label>Text style</Label>
              <ToggleGroup
                type="multiple"
                value={formatting}
                onValueChange={setFormatting}
                className="justify-start"
              >
                <ToggleGroupItem value="bold" aria-label="Bold">
                  <Bold className="size-4" />
                </ToggleGroupItem>
                <ToggleGroupItem value="italic" aria-label="Italic">
                  <Italic className="size-4" />
                </ToggleGroupItem>
                <ToggleGroupItem value="underline" aria-label="Underline">
                  <Underline className="size-4" />
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-2">
              <Label>Alignment</Label>
              <ToggleGroup
                type="single"
                value={align}
                onValueChange={(value) => {
                  if (value) setAlign(value);
                }}
                className="justify-start"
              >
                <ToggleGroupItem value="left" aria-label="Align left">
                  <AlignLeft className="size-4" />
                </ToggleGroupItem>
                <ToggleGroupItem value="center" aria-label="Align center">
                  <AlignCenter className="size-4" />
                </ToggleGroupItem>
                <ToggleGroupItem value="right" aria-label="Align right">
                  <AlignRight className="size-4" />
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </ShowcaseTile>

          {/* react-hook-form + zod Form */}
          <ShowcaseTile
            title="Validated form"
            description="react-hook-form + Zod with inline messages."
            className="md:col-span-2 lg:col-span-3"
          >
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="grid grid-cols-1 gap-5 sm:grid-cols-2"
              >
                <FormField
                  control={form.control}
                  name="username"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Username</FormLabel>
                      <FormControl>
                        <Input placeholder="grovia_dev" {...field} />
                      </FormControl>
                      <FormDescription>
                        This is your public display name.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          placeholder="you@grovia.dev"
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        We&apos;ll only use this to reach you.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
                  <p
                    className="text-sm text-muted-foreground"
                    aria-live="polite"
                  >
                    {submitted
                      ? `Saved ${submitted.username} (${submitted.email}).`
                      : "Fill in the fields and submit to validate."}
                  </p>
                  <Button type="submit" className="group pr-2">
                    Get started
                    <span className="ml-1 flex size-7 items-center justify-center rounded-full bg-primary-foreground text-primary transition-transform group-hover:translate-x-0.5">
                      <ArrowRight className="size-4" />
                    </span>
                  </Button>
                </div>
              </form>
            </Form>
          </ShowcaseTile>
        </div>
      </div>
    </section>
  );
}
