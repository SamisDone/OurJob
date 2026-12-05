"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

const KEY = "ourjob-look";
const EVENT = "ourjob-look-change";
const CLASS = "look-proposed";
type Look = "current" | "proposed";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const readLook = (): Look => (localStorage.getItem(KEY) === "proposed" ? "proposed" : "current");

/**
 * Dev-only: switches /design and the /preview screens between the current look
 * and the proposed one (globals.css, :root.look-proposed). The choice is kept in
 * localStorage so it carries from the style tile to the previews, and the class
 * is removed when the page unmounts, so real screens never get it.
 */
export function LookSwitch({ floating = false }: { floating?: boolean }) {
  const look = useSyncExternalStore(subscribe, readLook, () => "current" as Look);

  useEffect(() => {
    document.documentElement.classList.toggle(CLASS, look === "proposed");
  }, [look]);

  useEffect(() => () => document.documentElement.classList.remove(CLASS), []);

  function choose(next: string) {
    if (next !== "current" && next !== "proposed") return;
    localStorage.setItem(KEY, next);
    window.dispatchEvent(new Event(EVENT));
  }

  return (
    <ToggleGroup
      type="single"
      variant="outline"
      aria-label="Look"
      value={look}
      onValueChange={choose}
      className={cn(floating && "fixed right-4 bottom-24 z-50 bg-background shadow-md md:bottom-4")}
    >
      <ToggleGroupItem value="current">Current look</ToggleGroupItem>
      <ToggleGroupItem value="proposed">Proposed look</ToggleGroupItem>
    </ToggleGroup>
  );
}
