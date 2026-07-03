/**
 * Grovia UI — documentation registry.
 * Single source of truth for the docs sidebar, the components index, and each
 * generated component page. Mirrors the structure of ui.shadcn.com/docs.
 */

export interface DocItem {
  slug: string;
  name: string;
  description: string;
  /** npm packages a manual install would need (shown in the Installation tab). */
  dependencies?: string[];
}

export interface DocGroup {
  title: string;
  items: DocItem[];
}

export const gettingStarted: DocItem[] = [
  { slug: "introduction", name: "Introduction", description: "A warm, premium component library and design system built with Next.js, Tailwind CSS and Radix UI." },
  { slug: "installation", name: "Installation", description: "How to install dependencies and structure your app." },
  { slug: "theming", name: "Theming", description: "Use CSS variables and tokens to theme Grovia UI." },
  { slug: "dark-mode", name: "Dark mode", description: "Adding the warm dark theme with next-themes." },
];

export const components: DocItem[] = [
  { slug: "accordion", name: "Accordion", description: "A vertically stacked set of interactive headings that each reveal a section of content.", dependencies: ["@radix-ui/react-accordion"] },
  { slug: "alert", name: "Alert", description: "Displays a callout for user attention." },
  { slug: "alert-dialog", name: "Alert Dialog", description: "A modal dialog that interrupts the user with important content and expects a response.", dependencies: ["@radix-ui/react-alert-dialog"] },
  { slug: "aspect-ratio", name: "Aspect Ratio", description: "Displays content within a desired ratio.", dependencies: ["@radix-ui/react-aspect-ratio"] },
  { slug: "attachment", name: "Attachment", description: "A compact file attachment chip with icon, name, size and a remove action." },
  { slug: "avatar", name: "Avatar", description: "An image element with a fallback for representing the user.", dependencies: ["@radix-ui/react-avatar"] },
  { slug: "badge", name: "Badge", description: "Displays a badge or a component that looks like a badge." },
  { slug: "breadcrumb", name: "Breadcrumb", description: "Displays the path to the current resource using a hierarchy of links." },
  { slug: "bubble", name: "Bubble", description: "A chat message bubble for conversational interfaces." },
  { slug: "button", name: "Button", description: "Displays a button or a component that looks like a button." },
  { slug: "button-group", name: "Button Group", description: "Group related buttons into a connected segmented control." },
  { slug: "calendar", name: "Calendar", description: "A date field component that allows users to enter and edit dates.", dependencies: ["react-day-picker", "date-fns"] },
  { slug: "card", name: "Card", description: "Displays a card with header, content and footer." },
  { slug: "carousel", name: "Carousel", description: "A carousel with motion and swipe, built with Embla.", dependencies: ["embla-carousel-react"] },
  { slug: "chart", name: "Chart", description: "Beautiful charts built on top of Recharts.", dependencies: ["recharts"] },
  { slug: "checkbox", name: "Checkbox", description: "A control that allows the user to toggle between checked and not checked.", dependencies: ["@radix-ui/react-checkbox"] },
  { slug: "collapsible", name: "Collapsible", description: "An interactive component which expands/collapses a panel.", dependencies: ["@radix-ui/react-collapsible"] },
  { slug: "combobox", name: "Combobox", description: "An autocomplete input and command palette with a list of suggestions." },
  { slug: "command", name: "Command", description: "Fast, composable, unstyled command menu.", dependencies: ["cmdk"] },
  { slug: "context-menu", name: "Context Menu", description: "Displays a menu located at the pointer, triggered by a right click.", dependencies: ["@radix-ui/react-context-menu"] },
  { slug: "data-table", name: "Data Table", description: "Powerful tables and data grids built with TanStack Table.", dependencies: ["@tanstack/react-table"] },
  { slug: "date-picker", name: "Date Picker", description: "A date picker component with a calendar in a popover.", dependencies: ["react-day-picker", "date-fns"] },
  { slug: "dialog", name: "Dialog", description: "A window overlaid on the primary window, rendering the content underneath inert.", dependencies: ["@radix-ui/react-dialog"] },
  { slug: "direction", name: "Direction", description: "A provider for setting text direction (LTR / RTL)." },
  { slug: "drawer", name: "Drawer", description: "A drawer component for mobile and desktop.", dependencies: ["vaul"] },
  { slug: "dropdown-menu", name: "Dropdown Menu", description: "Displays a menu to the user triggered by a button.", dependencies: ["@radix-ui/react-dropdown-menu"] },
  { slug: "empty", name: "Empty", description: "A placeholder for empty states with a media slot and call to action." },
  { slug: "field", name: "Field", description: "Accessible form field primitives with labels, descriptions and errors." },
  { slug: "hover-card", name: "Hover Card", description: "For sighted users to preview content available behind a link.", dependencies: ["@radix-ui/react-hover-card"] },
  { slug: "input", name: "Input", description: "Displays a form input field or a component that looks like an input field." },
  { slug: "input-group", name: "Input Group", description: "An input with leading/trailing addons, buttons and text." },
  { slug: "input-otp", name: "Input OTP", description: "Accessible one-time-password component with copy-paste.", dependencies: ["input-otp"] },
  { slug: "item", name: "Item", description: "A flexible list-item row with media, content and actions." },
  { slug: "kbd", name: "Kbd", description: "Displays keyboard keys and shortcut hints." },
  { slug: "label", name: "Label", description: "Renders an accessible label associated with controls.", dependencies: ["@radix-ui/react-label"] },
  { slug: "marker", name: "Marker", description: "Status dots, pills and pins for timelines, maps and annotations." },
  { slug: "menubar", name: "Menubar", description: "A visually persistent menu common in desktop applications.", dependencies: ["@radix-ui/react-menubar"] },
  { slug: "message", name: "Message", description: "A chat message row with avatar, header and a bubble." },
  { slug: "message-scroller", name: "Message Scroller", description: "An auto-scrolling message list that sticks to the latest message." },
  { slug: "native-select", name: "Native Select", description: "A styled native select element." },
  { slug: "navigation-menu", name: "Navigation Menu", description: "A collection of links for navigating websites.", dependencies: ["@radix-ui/react-navigation-menu"] },
  { slug: "pagination", name: "Pagination", description: "Pagination with page navigation, next and previous links." },
  { slug: "popover", name: "Popover", description: "Displays rich content in a portal, triggered by a button.", dependencies: ["@radix-ui/react-popover"] },
  { slug: "progress", name: "Progress", description: "Displays an indicator showing the completion progress of a task.", dependencies: ["@radix-ui/react-progress"] },
  { slug: "radio-group", name: "Radio Group", description: "A set of checkable buttons where only one can be checked at a time.", dependencies: ["@radix-ui/react-radio-group"] },
  { slug: "resizable", name: "Resizable", description: "Accessible resizable panel groups and layouts.", dependencies: ["react-resizable-panels"] },
  { slug: "scroll-area", name: "Scroll Area", description: "Augments native scroll functionality for custom, cross-browser styling.", dependencies: ["@radix-ui/react-scroll-area"] },
  { slug: "select", name: "Select", description: "Displays a list of options for the user to pick from, triggered by a button.", dependencies: ["@radix-ui/react-select"] },
  { slug: "separator", name: "Separator", description: "Visually or semantically separates content.", dependencies: ["@radix-ui/react-separator"] },
  { slug: "sheet", name: "Sheet", description: "Extends the Dialog component to display content that complements the screen.", dependencies: ["@radix-ui/react-dialog"] },
  { slug: "sidebar", name: "Sidebar", description: "A composable, themeable and customizable sidebar." },
  { slug: "skeleton", name: "Skeleton", description: "Use to show a placeholder while content is loading." },
  { slug: "slider", name: "Slider", description: "An input where the user selects a value from within a given range.", dependencies: ["@radix-ui/react-slider"] },
  { slug: "sonner", name: "Sonner", description: "An opinionated toast component for React.", dependencies: ["sonner"] },
  { slug: "spinner", name: "Spinner", description: "An indeterminate loading indicator." },
  { slug: "switch", name: "Switch", description: "A control that allows the user to toggle between checked and not checked.", dependencies: ["@radix-ui/react-switch"] },
  { slug: "table", name: "Table", description: "A responsive table component." },
  { slug: "tabs", name: "Tabs", description: "A set of layered sections of content displayed one at a time.", dependencies: ["@radix-ui/react-tabs"] },
  { slug: "textarea", name: "Textarea", description: "Displays a form textarea or a component that looks like a textarea." },
  { slug: "toast", name: "Toast", description: "A succinct message that is displayed temporarily.", dependencies: ["@radix-ui/react-toast"] },
  { slug: "toggle", name: "Toggle", description: "A two-state button that can be either on or off.", dependencies: ["@radix-ui/react-toggle"] },
  { slug: "toggle-group", name: "Toggle Group", description: "A set of two-state buttons that can be toggled on or off.", dependencies: ["@radix-ui/react-toggle-group"] },
  { slug: "tooltip", name: "Tooltip", description: "A popup that displays information related to an element on focus or hover.", dependencies: ["@radix-ui/react-tooltip"] },
  { slug: "typography", name: "Typography", description: "Styles for headings, paragraphs, lists and inline code." },
];

export const docGroups: DocGroup[] = [
  { title: "Getting Started", items: gettingStarted },
  { title: "Components", items: components },
];

const componentBySlug = new Map(components.map((c) => [c.slug, c]));

export function getComponent(slug: string): DocItem | undefined {
  return componentBySlug.get(slug);
}

/** Flat, ordered list of component slugs for prev/next navigation. */
export const componentSlugs: string[] = components.map((c) => c.slug);
