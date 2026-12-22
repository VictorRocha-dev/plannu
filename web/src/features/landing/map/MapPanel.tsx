import { CheckIcon } from "@/components/icons";
import { solarIcon } from "@/components/icons/icon";
import { Chip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import { cx } from "@/lib/cx";
import { ISLANDS, MAP_COPY, type Island, type IslandId } from "./map-content";

const PauseIcon = solarIcon("PauseIcon", <path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />, <path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />);
const PlayIcon = solarIcon("PlayIcon", <path d="M8 5.5v13l10-6.5-10-6.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />, <path d="M8 5.5v13l10-6.5-10-6.5Z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />);

/** The name, the sentence and the three facts of the chosen island. Announced only when the visitor is the one choosing. */
export function IslandCard({ island, polite, className }: { island: Island; polite: boolean; className?: string }) {
  return (
    <div aria-live={polite ? "polite" : "off"} className={cx("rounded-2xl border border-line bg-surface p-4 text-left sm:max-xl:px-5 shadow-popover", className)}>
      <div key={island.id} className="map-card sm:max-xl:grid sm:max-xl:grid-cols-[4fr_5fr] sm:max-xl:gap-x-6">
        <div>
          <h3 className="text-[18px] font-semibold tracking-tight text-ink">{island.name}</h3>
          <p className="mt-1 text-[14.5px] leading-[1.45] text-ink-muted">{island.text}</p>
        </div>
        <ul className="mt-3 grid content-start gap-1.5 border-t border-line pt-3 sm:max-xl:mt-0 sm:max-xl:border-t-0 sm:max-xl:border-l sm:max-xl:pt-0 sm:max-xl:pl-6">
          {island.facts.map((fact) => (
            <li key={fact} className="flex items-start gap-2.5 text-[14px] leading-[1.4] text-ink">
              <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent-text" />
              {fact}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** One button per island, and the one that stops or resumes the automatic change. */
export function IslandChips({ active, onPick, auto, onToggle, canPlay }: { active: IslandId; onPick: (id: IslandId) => void; auto: boolean; onToggle: () => void; canPlay: boolean }) {
  return (
    <div className="map-aside mt-4 flex flex-wrap items-center justify-center gap-2" role="group" aria-label={MAP_COPY.chips}>
      {ISLANDS.map(({ id, name }) => (
        <Chip key={id} active={active === id} onClick={() => onPick(id)} className="max-sm:h-10">
          {name}
        </Chip>
      ))}
      {canPlay ? <IconButton label={auto ? MAP_COPY.pause : MAP_COPY.resume} icon={auto ? PauseIcon : PlayIcon} size="sm" onClick={onToggle} className="border border-line" /> : null}
    </div>
  );
}

/** Every island and its facts in the text of the page, for whoever does not see the drawing. */
export function IslandList() {
  return (
    <ul className="sr-only">
      {ISLANDS.map(({ id, name, text, facts }) => (
        <li key={id}>
          {name}. {text} {facts.join(". ")}.
        </li>
      ))}
    </ul>
  );
}
