import { BanknoteIcon, DatabaseIcon, DownloadIcon, EyeOffIcon, ShieldCheckIcon, type IconType } from "@/components/icons";
import { OPEN } from "./open-content";

// One icon per chip, in the order of OPEN.secure.chips.
const ICONS: IconType[] = [DatabaseIcon, ShieldCheckIcon, BanknoteIcon, EyeOffIcon, DownloadIcon];
// Each chip sits a little left or right of the one above, as stacked stickers.
const SHIFT = ["-translate-x-3", "translate-x-4", "-translate-x-1", "translate-x-5", "-translate-x-4"];

const FIELD = Array.from({ length: 22 }, (_, row) => Array.from({ length: 30 }, (_, col) => ((row * 7 + col * 13 + row * col * 3) % 5 < 2 ? "1" : "0")).join(" "));

/** A field of faint zeros and ones, and the five things that are true about the safety of an account. */
export function SecureArt() {
  return (
    <div className="lp-art lp-art-field relative mx-auto aspect-square w-full max-w-[400px]">
      <div className="lp-bits" aria-hidden="true">
        {FIELD.map((line, index) => (
          <p key={index}>{line}</p>
        ))}
      </div>
      <ul className="absolute inset-x-0 top-[17%] flex flex-col items-center gap-2.5">
        {OPEN.secure.chips.map((chip, index) => {
          const Icon = ICONS[index];
          return (
            <li key={chip} className={`lp-pill ${SHIFT[index]}`}>
              <Icon size={18} aria-hidden="true" className="shrink-0 text-ink-muted" />
              {chip}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
