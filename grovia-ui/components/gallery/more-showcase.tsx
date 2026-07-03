"use client";

import * as React from "react";
import { type ColumnDef } from "@tanstack/react-table";
import {
  Bell,
  Copy,
  CreditCard,
  FileText,
  Inbox,
  Plus,
  Search,
  Settings,
  User,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ButtonGroup,
  ButtonGroupText,
} from "@/components/ui/button-group";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Marker } from "@/components/ui/marker";
import {
  TypographyBlockquote,
  TypographyH3,
  TypographyInlineCode,
  TypographyMuted,
  TypographyP,
} from "@/components/ui/typography";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { DataTable } from "@/components/ui/data-table";

interface ShowcaseCardProps {
  title: string;
  description: string;
  children: React.ReactNode;
  className?: string;
}

function ShowcaseCard({
  title,
  description,
  children,
  className,
}: ShowcaseCardProps) {
  return (
    <Card className={cn("rounded-xl bg-card shadow-card", className)}>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const FRAMEWORK_OPTIONS: ComboboxOption[] = [
  { label: "Next.js", value: "next" },
  { label: "Remix", value: "remix" },
  { label: "Astro", value: "astro" },
  { label: "SvelteKit", value: "svelte" },
  { label: "Nuxt", value: "nuxt" },
];

interface Invoice {
  id: string;
  customer: string;
  status: "Paid" | "Pending" | "Overdue";
  amount: string;
}

const INVOICES: Invoice[] = [
  { id: "INV-001", customer: "Acme Inc.", status: "Paid", amount: "$1,200" },
  { id: "INV-002", customer: "Globex", status: "Pending", amount: "$840" },
  { id: "INV-003", customer: "Initech", status: "Overdue", amount: "$2,150" },
  { id: "INV-004", customer: "Umbrella", status: "Paid", amount: "$560" },
  { id: "INV-005", customer: "Stark Co.", status: "Pending", amount: "$3,300" },
];

const INVOICE_COLUMNS: ColumnDef<Invoice>[] = [
  { accessorKey: "id", header: "Invoice" },
  { accessorKey: "customer", header: "Customer" },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const status = row.original.status;
      const variant =
        status === "Paid"
          ? "success"
          : status === "Pending"
            ? "warning"
            : "destructive";
      return <Badge variant={variant}>{status}</Badge>;
    },
  },
  {
    accessorKey: "amount",
    header: "Amount",
    cell: ({ row }) => (
      <span className="font-medium text-foreground">{row.original.amount}</span>
    ),
  },
];

export function MoreShowcase() {
  const [segment, setSegment] = React.useState<"day" | "week" | "month">(
    "week"
  );
  const [framework, setFramework] = React.useState<string>("next");
  const [plan, setPlan] = React.useState<string>("pro");
  const [date, setDate] = React.useState<Date | undefined>(new Date());
  const [submitting, setSubmitting] = React.useState(false);

  const segments: ReadonlyArray<{ id: "day" | "week" | "month"; label: string }> =
    [
      { id: "day", label: "Day" },
      { id: "week", label: "Week" },
      { id: "month", label: "Month" },
    ];

  const handleLoadingClick = React.useCallback(() => {
    setSubmitting(true);
    const timer = window.setTimeout(() => setSubmitting(false), 1600);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section className="w-full">
      <div className="mb-8 flex flex-col gap-3">
        <Badge variant="highlight" className="w-fit uppercase tracking-wide">
          More components
        </Badge>
        <h2 className="text-3xl font-semibold tracking-tight text-foreground">
          The complete Grovia toolkit
        </h2>
        <p className="max-w-2xl text-muted-foreground">
          Segmented controls, input groups, data tables and more — every piece
          fully interactive, accessible, and tuned to the warm Grovia palette.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <ShowcaseCard
          title="ButtonGroup"
          description="Connected segmented controls and labelled groups."
        >
          <div className="flex flex-col gap-4">
            <ButtonGroup aria-label="Choose a time range">
              {segments.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  variant={segment === item.id ? "default" : "outline"}
                  size="sm"
                  aria-pressed={segment === item.id}
                  onClick={() => setSegment(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </ButtonGroup>
            <ButtonGroup size="sm">
              <ButtonGroupText>Qty</ButtonGroupText>
              <Button type="button" variant="outline" size="sm">
                <Plus aria-hidden="true" />
                Add item
              </Button>
            </ButtonGroup>
            <TypographyMuted>
              Selected: <span className="capitalize">{segment}</span>
            </TypographyMuted>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="InputGroup"
          description="Inputs with leading icons, trailing buttons and text addons."
        >
          <div className="flex flex-col gap-4">
            <InputGroup>
              <InputGroupAddon align="inline-start">
                <Search aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="Search components"
                aria-label="Search components"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton type="button">Go</InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <InputGroup>
              <InputGroupAddon align="inline-start">
                <InputGroupText>https://</InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                placeholder="grovia.dev"
                aria-label="Website URL"
              />
            </InputGroup>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="NativeSelect"
          description="A styled native select with a custom chevron."
        >
          <div className="flex flex-col gap-3">
            <NativeSelect
              value={plan}
              onChange={(event) => setPlan(event.target.value)}
              aria-label="Select a plan"
            >
              <option value="free">Free</option>
              <option value="pro">Pro</option>
              <option value="team">Team</option>
              <option value="enterprise">Enterprise</option>
            </NativeSelect>
            <TypographyMuted>
              Current plan: <span className="capitalize">{plan}</span>
            </TypographyMuted>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="Field"
          description="Labelled fields with descriptions and inline errors."
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="more-field-name">Full name</FieldLabel>
              <Input id="more-field-name" placeholder="Ada Lovelace" />
              <FieldDescription>As it appears on your account.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="more-field-email">Email</FieldLabel>
              <Input
                id="more-field-email"
                type="email"
                placeholder="ada@grovia.dev"
              />
              <FieldDescription>We never share your email.</FieldDescription>
            </Field>
            <Field data-invalid="true">
              <FieldLabel htmlFor="more-field-handle">Handle</FieldLabel>
              <Input
                id="more-field-handle"
                aria-invalid="true"
                defaultValue="ada lovelace"
              />
              <FieldError>Handles cannot contain spaces.</FieldError>
            </Field>
          </FieldGroup>
        </ShowcaseCard>

        <ShowcaseCard
          title="Item"
          description="List rows with media, content and trailing actions."
        >
          <ItemGroup className="gap-2">
            <Item variant="outline">
              <ItemMedia variant="icon">
                <User aria-hidden="true" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Profile</ItemTitle>
                <ItemDescription>Manage your public details.</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button type="button" variant="outline" size="sm">
                  Edit
                </Button>
              </ItemActions>
            </Item>
            <Item variant="outline">
              <ItemMedia variant="icon">
                <Bell aria-hidden="true" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Notifications</ItemTitle>
                <ItemDescription>Choose what you hear about.</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button type="button" variant="outline" size="sm">
                  Edit
                </Button>
              </ItemActions>
            </Item>
            <Item variant="outline">
              <ItemMedia variant="icon">
                <CreditCard aria-hidden="true" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Billing</ItemTitle>
                <ItemDescription>Update cards and invoices.</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button type="button" variant="outline" size="sm">
                  Edit
                </Button>
              </ItemActions>
            </Item>
          </ItemGroup>
        </ShowcaseCard>

        <ShowcaseCard
          title="Kbd"
          description="Keyboard shortcut hints, single keys and combos."
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <TypographyMuted>Command palette</TypographyMuted>
              <KbdGroup>
                <Kbd>⌘</Kbd>
                <Kbd>K</Kbd>
              </KbdGroup>
            </div>
            <div className="flex items-center justify-between">
              <TypographyMuted>Copy selection</TypographyMuted>
              <KbdGroup>
                <Kbd>Ctrl</Kbd>
                <span className="text-xs text-muted-foreground">+</span>
                <Kbd>C</Kbd>
              </KbdGroup>
            </div>
            <div className="flex items-center justify-between">
              <TypographyMuted>Save</TypographyMuted>
              <KbdGroup>
                <Kbd>⌘</Kbd>
                <span className="text-xs text-muted-foreground">+</span>
                <Kbd>S</Kbd>
              </KbdGroup>
            </div>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="Spinner"
          description="Loading indicators across sizes and inside buttons."
        >
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-5">
              <Spinner size="sm" />
              <Spinner size="default" />
              <Spinner size="lg" />
              <Spinner size="xl" />
            </div>
            <Button
              type="button"
              onClick={handleLoadingClick}
              disabled={submitting}
              className="w-fit"
            >
              {submitting ? (
                <Spinner size="sm" className="text-primary-foreground" />
              ) : null}
              {submitting ? "Loading" : "Start task"}
            </Button>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="Empty"
          description="A friendly empty-state with a call to action."
        >
          <Empty className="p-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Inbox aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No messages yet</EmptyTitle>
              <EmptyDescription>
                When teammates reach out, their notes land right here.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" size="sm">
                <Plus aria-hidden="true" />
                New message
              </Button>
            </EmptyContent>
          </Empty>
        </ShowcaseCard>

        <ShowcaseCard
          title="Marker"
          description="Dots, pills and pins across the status palette."
        >
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-4">
              <Marker variant="dot" color="success" aria-label="Online" />
              <Marker variant="dot" color="warning" aria-label="Away" />
              <Marker variant="dot" color="destructive" aria-label="Offline" />
              <Marker variant="dot" color="sky" aria-label="Syncing" />
              <Marker variant="dot" color="violet" aria-label="Beta" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Marker variant="pill" color="success" label="Active" />
              <Marker variant="pill" color="warning" label="Pending" />
              <Marker variant="pill" color="destructive" label="Failed" />
              <Marker variant="pill" color="sky" label="Synced" />
              <Marker variant="pill" color="violet" label="Preview" />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Marker variant="pin" color="success" label="HQ" />
              <Marker variant="pin" color="destructive" label="Alert" />
              <Marker variant="pin" color="sky" label="Hub" />
            </div>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="Typography"
          description="Consistent headings, prose and inline code."
        >
          <div>
            <TypographyH3>Building blocks</TypographyH3>
            <TypographyP>
              Grovia ships a typographic scale tuned for warm, readable UI.
            </TypographyP>
            <TypographyBlockquote>
              Good defaults beat endless configuration.
            </TypographyBlockquote>
            <TypographyP>
              Install with{" "}
              <TypographyInlineCode>npm i grovia-ui</TypographyInlineCode>.
            </TypographyP>
            <TypographyMuted>Last updated moments ago.</TypographyMuted>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="Combobox"
          description="A searchable select with live selection state."
        >
          <div className="flex flex-col gap-3">
            <Combobox
              options={FRAMEWORK_OPTIONS}
              value={framework}
              onValueChange={setFramework}
              placeholder="Select a framework"
              searchPlaceholder="Search frameworks..."
            />
            <TypographyMuted>
              {framework
                ? `Selected: ${
                    FRAMEWORK_OPTIONS.find((o) => o.value === framework)?.label
                  }`
                : "Nothing selected yet."}
            </TypographyMuted>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="DatePicker"
          description="A popover calendar wired to React state."
        >
          <div className="flex flex-col gap-3">
            <DatePicker
              value={date}
              onChange={setDate}
              className="w-full"
              placeholder="Choose a date"
            />
            <TypographyMuted>
              {date
                ? `Selected: ${date.toLocaleDateString()}`
                : "No date chosen."}
            </TypographyMuted>
          </div>
        </ShowcaseCard>

        <ShowcaseCard
          title="DataTable"
          description="A compact sortable, searchable table."
          className="md:col-span-2 xl:col-span-3"
        >
          <DataTable
            columns={INVOICE_COLUMNS}
            data={INVOICES}
            searchKey="customer"
            searchPlaceholder="Search customers..."
          />
        </ShowcaseCard>
      </div>
    </section>
  );
}
