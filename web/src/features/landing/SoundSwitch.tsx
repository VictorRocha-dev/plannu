"use client";

import { useSyncExternalStore } from "react";
import { VolumeIcon, VolumeOffIcon } from "@/components/icons";
import { useStoredState } from "@/hooks/useStoredState";
import { cx } from "@/lib/cx";
import { playFeedback, primeFeedback, SOUNDS_KEY, soundReady, subscribeSound } from "@/lib/feedback";

/**
 * Turns the sound of day 31 on and off, and says the truth about it: "ligado" only when the browser lets the page be heard, not only when
 * the person wants it. The choice is the same "Sons" of the settings. With reduced motion there is no celebration, so nothing to hear.
 */
export function SoundSwitch({ className }: { className?: string }) {
  const [wanted, setWanted] = useStoredState(SOUNDS_KEY, true);
  const ready = useSyncExternalStore(subscribeSound, soundReady, () => false);
  const on = wanted && ready;
  const Icon = on ? VolumeIcon : VolumeOffIcon;
  const toggle = () => {
    setWanted(!on);
    if (on) return;
    // This click is what unlocks the browser, and the sound itself is the answer to it.
    primeFeedback();
    playFeedback("created");
  };
  return (
    <button
      type="button"
      data-sound={on ? "on" : "off"}
      onClick={toggle}
      className={cx("inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface pr-3.5 pl-2.5 text-[14px] font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:hidden max-sm:h-10", className)}
    >
      <Icon aria-hidden="true" className={cx("size-[18px]", on && "text-accent-text")} />
      {on ? "Som ligado" : "Som desligado"}
      <span className={on ? "sr-only" : "font-semibold text-accent-text"}>{on ? "Desligar" : "Ligar"}</span>
    </button>
  );
}
