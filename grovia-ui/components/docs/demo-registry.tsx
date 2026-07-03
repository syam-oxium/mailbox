import type { ComponentType } from "react";

import AccordionDemo from "@/components/docs/demos/accordion";
import AlertDemo from "@/components/docs/demos/alert";
import AlertDialogDemo from "@/components/docs/demos/alert-dialog";
import AspectRatioDemo from "@/components/docs/demos/aspect-ratio";
import AttachmentDemo from "@/components/docs/demos/attachment";
import AvatarDemo from "@/components/docs/demos/avatar";
import BadgeDemo from "@/components/docs/demos/badge";
import BreadcrumbDemo from "@/components/docs/demos/breadcrumb";
import BubbleDemo from "@/components/docs/demos/bubble";
import ButtonDemo from "@/components/docs/demos/button";
import ButtonGroupDemo from "@/components/docs/demos/button-group";
import CalendarDemo from "@/components/docs/demos/calendar";
import CardDemo from "@/components/docs/demos/card";
import CarouselDemo from "@/components/docs/demos/carousel";
import ChartDemo from "@/components/docs/demos/chart";
import CheckboxDemo from "@/components/docs/demos/checkbox";
import CollapsibleDemo from "@/components/docs/demos/collapsible";
import ComboboxDemo from "@/components/docs/demos/combobox";
import CommandDemo from "@/components/docs/demos/command";
import ContextMenuDemo from "@/components/docs/demos/context-menu";
import DataTableDemo from "@/components/docs/demos/data-table";
import DatePickerDemo from "@/components/docs/demos/date-picker";
import DialogDemo from "@/components/docs/demos/dialog";
import DirectionDemo from "@/components/docs/demos/direction";
import DrawerDemo from "@/components/docs/demos/drawer";
import DropdownMenuDemo from "@/components/docs/demos/dropdown-menu";
import EmptyDemo from "@/components/docs/demos/empty";
import FieldDemo from "@/components/docs/demos/field";
import HoverCardDemo from "@/components/docs/demos/hover-card";
import InputDemo from "@/components/docs/demos/input";
import InputGroupDemo from "@/components/docs/demos/input-group";
import InputOtpDemo from "@/components/docs/demos/input-otp";
import ItemDemo from "@/components/docs/demos/item";
import KbdDemo from "@/components/docs/demos/kbd";
import LabelDemo from "@/components/docs/demos/label";
import MarkerDemo from "@/components/docs/demos/marker";
import MenubarDemo from "@/components/docs/demos/menubar";
import MessageDemo from "@/components/docs/demos/message";
import MessageScrollerDemo from "@/components/docs/demos/message-scroller";
import NativeSelectDemo from "@/components/docs/demos/native-select";
import NavigationMenuDemo from "@/components/docs/demos/navigation-menu";
import PaginationDemo from "@/components/docs/demos/pagination";
import PopoverDemo from "@/components/docs/demos/popover";
import ProgressDemo from "@/components/docs/demos/progress";
import RadioGroupDemo from "@/components/docs/demos/radio-group";
import ResizableDemo from "@/components/docs/demos/resizable";
import ScrollAreaDemo from "@/components/docs/demos/scroll-area";
import SelectDemo from "@/components/docs/demos/select";
import SeparatorDemo from "@/components/docs/demos/separator";
import SheetDemo from "@/components/docs/demos/sheet";
import SidebarDemo from "@/components/docs/demos/sidebar";
import SkeletonDemo from "@/components/docs/demos/skeleton";
import SliderDemo from "@/components/docs/demos/slider";
import SonnerDemo from "@/components/docs/demos/sonner";
import SpinnerDemo from "@/components/docs/demos/spinner";
import SwitchDemo from "@/components/docs/demos/switch";
import TableDemo from "@/components/docs/demos/table";
import TabsDemo from "@/components/docs/demos/tabs";
import TextareaDemo from "@/components/docs/demos/textarea";
import ToastDemo from "@/components/docs/demos/toast";
import ToggleDemo from "@/components/docs/demos/toggle";
import ToggleGroupDemo from "@/components/docs/demos/toggle-group";
import TooltipDemo from "@/components/docs/demos/tooltip";
import TypographyDemo from "@/components/docs/demos/typography";

/** Maps a component slug to its live documentation demo. */
export const demoRegistry: Record<string, ComponentType> = {
  "accordion": AccordionDemo,
  "alert": AlertDemo,
  "alert-dialog": AlertDialogDemo,
  "aspect-ratio": AspectRatioDemo,
  "attachment": AttachmentDemo,
  "avatar": AvatarDemo,
  "badge": BadgeDemo,
  "breadcrumb": BreadcrumbDemo,
  "bubble": BubbleDemo,
  "button": ButtonDemo,
  "button-group": ButtonGroupDemo,
  "calendar": CalendarDemo,
  "card": CardDemo,
  "carousel": CarouselDemo,
  "chart": ChartDemo,
  "checkbox": CheckboxDemo,
  "collapsible": CollapsibleDemo,
  "combobox": ComboboxDemo,
  "command": CommandDemo,
  "context-menu": ContextMenuDemo,
  "data-table": DataTableDemo,
  "date-picker": DatePickerDemo,
  "dialog": DialogDemo,
  "direction": DirectionDemo,
  "drawer": DrawerDemo,
  "dropdown-menu": DropdownMenuDemo,
  "empty": EmptyDemo,
  "field": FieldDemo,
  "hover-card": HoverCardDemo,
  "input": InputDemo,
  "input-group": InputGroupDemo,
  "input-otp": InputOtpDemo,
  "item": ItemDemo,
  "kbd": KbdDemo,
  "label": LabelDemo,
  "marker": MarkerDemo,
  "menubar": MenubarDemo,
  "message": MessageDemo,
  "message-scroller": MessageScrollerDemo,
  "native-select": NativeSelectDemo,
  "navigation-menu": NavigationMenuDemo,
  "pagination": PaginationDemo,
  "popover": PopoverDemo,
  "progress": ProgressDemo,
  "radio-group": RadioGroupDemo,
  "resizable": ResizableDemo,
  "scroll-area": ScrollAreaDemo,
  "select": SelectDemo,
  "separator": SeparatorDemo,
  "sheet": SheetDemo,
  "sidebar": SidebarDemo,
  "skeleton": SkeletonDemo,
  "slider": SliderDemo,
  "sonner": SonnerDemo,
  "spinner": SpinnerDemo,
  "switch": SwitchDemo,
  "table": TableDemo,
  "tabs": TabsDemo,
  "textarea": TextareaDemo,
  "toast": ToastDemo,
  "toggle": ToggleDemo,
  "toggle-group": ToggleGroupDemo,
  "tooltip": TooltipDemo,
  "typography": TypographyDemo,
};
