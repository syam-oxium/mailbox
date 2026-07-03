"use client";

import * as React from "react";
import { format } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface DatePickerProps {
  value?: Date;
  /** Uncontrolled initial value. Ignored when `value` is provided. */
  defaultValue?: Date;
  onChange?: (date?: Date) => void;
  placeholder?: string;
  className?: string;
  /** Forwarded to the trigger so a <Label htmlFor> can target the control. */
  id?: string;
  name?: string;
  "aria-label"?: string;
  disabled?: boolean;
}

const DatePicker = React.forwardRef<HTMLButtonElement, DatePickerProps>(
  (
    {
      value,
      defaultValue,
      onChange,
      placeholder = "Pick a date",
      className,
      id,
      name,
      "aria-label": ariaLabel,
      disabled,
    },
    ref
  ) => {
    const [internalDate, setInternalDate] = React.useState<Date | undefined>(
      defaultValue
    );
    const isControlled = value !== undefined;
    const selectedDate = isControlled ? value : internalDate;

    const handleSelect = (date?: Date) => {
      if (!isControlled) {
        setInternalDate(date);
      }
      onChange?.(date);
    };

    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            ref={ref}
            id={id}
            name={name}
            aria-label={ariaLabel}
            disabled={disabled}
            variant="outline"
            className={cn(
              "w-[240px] justify-start text-left font-normal",
              !selectedDate && "text-muted-foreground",
              className
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {selectedDate ? (
              format(selectedDate, "PPP")
            ) : (
              <span>{placeholder}</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={handleSelect}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    );
  }
);
DatePicker.displayName = "DatePicker";

export { DatePicker };
