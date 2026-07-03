"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";

export default function DrawerDemo() {
  const [goal, setGoal] = React.useState(2400);

  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button>Set daily goal</Button>
      </DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto w-full max-w-sm">
          <DrawerHeader>
            <DrawerTitle>Daily step goal</DrawerTitle>
            <DrawerDescription>
              Adjust how many steps you want to hit each day.
            </DrawerDescription>
          </DrawerHeader>

          <div className="flex items-center justify-center gap-4 p-4">
            <Button
              variant="outline"
              size="icon"
              aria-label="Decrease goal"
              onClick={() => setGoal((value) => Math.max(500, value - 100))}
            >
              <span className="text-lg leading-none">-</span>
            </Button>
            <div className="text-center">
              <div className="text-4xl font-bold tracking-tight text-foreground">
                {goal.toLocaleString()}
              </div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                steps / day
              </div>
            </div>
            <Button
              variant="outline"
              size="icon"
              aria-label="Increase goal"
              onClick={() => setGoal((value) => Math.min(10000, value + 100))}
            >
              <span className="text-lg leading-none">+</span>
            </Button>
          </div>

          <DrawerFooter>
            <DrawerClose asChild>
              <Button>Save goal</Button>
            </DrawerClose>
            <DrawerClose asChild>
              <Button variant="outline">Cancel</Button>
            </DrawerClose>
          </DrawerFooter>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
