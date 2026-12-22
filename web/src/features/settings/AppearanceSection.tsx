"use client";

import { useSyncExternalStore } from "react";
import { PaletteIcon } from "@/components/icons";
import { RadioMark } from "@/components/ui/Marks";
import { Switch } from "@/components/ui/Switch";
import { useStoredState } from "@/hooks/useStoredState";
import { cx } from "@/lib/cx";
import { SOUNDS_KEY } from "@/lib/feedback";
import { readTheme, serverTheme, setTheme, subscribeTheme, type Theme } from "@/lib/theme";
import { Section } from "./Section";

const THEMES: { value: Theme; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
];

/** Light or dark, picked on a miniature of the app, and the sounds. Applies at once, in this browser only. */
export function AppearanceSection() {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  const [sounds, setSounds] = useStoredState(SOUNDS_KEY, true);
  return (
    <Section title="Aparência" description="Vale só para este navegador" icon={PaletteIcon}>
      <div role="radiogroup" aria-label="Tema" className="grid grid-cols-2 gap-4">
        {THEMES.map(({ value, label }) => {
          const checked = theme === value;
          return (
            <label
              key={value}
              className={cx(
                "cursor-pointer overflow-hidden rounded-2xl border-2 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
                checked ? "border-accent" : "border-line hover:border-line-strong",
              )}
            >
              <input type="radio" name="theme" value={value} checked={checked} onChange={() => setTheme(value)} className="sr-only" />
              <Miniature theme={value} />
              <span className="flex items-center gap-2.5 px-4 py-3 text-[15px] font-medium text-ink">
                <RadioMark checked={checked} />
                {label}
              </span>
            </label>
          );
        })}
      </div>
      <div className="mt-6 border-t border-line pt-6">
        <Switch label="Sons e vibração" description="Um toque curto quando você guarda ou resgata da reserva." checked={sounds} onChange={setSounds} />
      </div>
    </Section>
  );
}

/** The app in small: menu, cards and bars. `.theme-light` and `.dark` give each one its own tokens, whatever the theme in use. */
function Miniature({ theme }: { theme: Theme }) {
  const line = "block h-1.5 rounded-full";
  return (
    <span aria-hidden="true" className={cx(theme === "dark" ? "dark" : "theme-light", "flex h-36 border-b border-line bg-page lg:h-59")}>
      <span className="flex w-[24%] flex-col gap-2 bg-nav p-3">
        <span className="mb-1 size-3.5 rounded-full bg-accent" />
        <span className={cx(line, "w-full bg-nav-text/70")} />
        <span className={cx(line, "w-3/4 bg-nav-text/30")} />
        <span className={cx(line, "w-5/6 bg-nav-text/30")} />
      </span>
      <span className="grid flex-1 grid-cols-2 gap-1.5 p-2 sm:gap-2.5 sm:p-3">
        <span className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-1.5 sm:p-2.5">
          <span className={cx(line, "w-1/2 bg-ink/70")} />
          <span className={cx(line, "w-full bg-line")} />
          <span className={cx(line, "w-3/4 bg-line")} />
          <span className="mt-auto h-3.5 w-1/2 rounded bg-accent" />
        </span>
        <span className="flex items-end gap-0.5 rounded-lg border border-line bg-surface p-1.5 sm:gap-1.5 sm:p-2.5">
          <span className="h-1/2 flex-1 rounded-sm bg-support" />
          <span className="h-3/4 flex-1 rounded-sm bg-accent" />
          <span className="h-full flex-1 rounded-sm bg-support" />
          <span className="h-2/5 flex-1 rounded-sm bg-accent" />
        </span>
      </span>
    </span>
  );
}
