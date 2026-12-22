import { CreditCardIcon, LandmarkIcon, PiggyBankIcon, WalletIcon, type IconType } from "@/components/icons";
import { findInstitution, isCustomMark, type CustomMark } from "@/config/institutions";
import { cx } from "@/lib/cx";

// Account and card marks: the institution's logo, or a glyph on a color when the user picked one.
// Accounts are round and cards are rounded squares, so a purchase on the card is told apart at a glance.

const GLYPHS: Record<CustomMark, IconType> = { bank: LandmarkIcon, carteira: WalletIcon, cofrinho: PiggyBankIcon, card: CreditCardIcon };

/**
 * Logos drawn on a transparent background. They sit whole on white (every other file fills its square and may be cropped);
 * the ones whose art reaches the corners also get a margin, so the round mark does not cut them.
 */
const LOOSE_LOGOS = new Set([
  "banco-bai", "banco-parana", "banco-poupanca-credito", "bilhete-unico", "contabilizei.bank", 
  "ifood-beneficios", "itau-ion", "stanford-federal-credit-union",
]);
const LOOSE_LOGOS_WITH_MARGIN = new Set(["astro-pay", "banco-comercio-industria", "binance", "conectcar", "cooperativa-unilos", "crypto-com", "google.play", "players-bank", "sem-parar", "shopee"]);

const logoFit = (id: string) => (LOOSE_LOGOS.has(id) ? "object-contain" : LOOSE_LOGOS_WITH_MARGIN.has(id) ? "object-contain p-[13%]" : "object-cover");

/** Ink that reads on a hex color (with or without "#"). */
function inkOn(hex: string) {
  const value = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [value >> 16, (value >> 8) & 255, value & 255];
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#101e4c" : "#ffffff";
}

type Props = { institution: string | null; name: string; /** Hex of a custom mark. */ color?: string | null; size?: number; /** `square` for cards. */ shape?: "round" | "square"; className?: string };

export function InstitutionMark({ institution, name, color, size = 40, shape = "round", className }: Props) {
  const bank = findInstitution(institution);
  const box = cx("grid shrink-0 place-items-center overflow-hidden", shape === "square" ? "rounded-[24%]" : "rounded-full", className);
  const style = { width: size, height: size };
  if (bank) {
    return (
      <span aria-hidden="true" className={cx(box, "relative bg-white after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-ink/10 after:ring-inset")} style={style}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, no resizing needed */}
        <img src={bank.file} alt="" loading="lazy" decoding="async" className={cx("absolute inset-0 size-full", logoFit(bank.id))} />
      </span>
    );
  }
  if (isCustomMark(institution)) {
    const Glyph = GLYPHS[institution];
    const background = `#${(color ?? "101e4c").replace("#", "")}`;
    return (
      <span aria-hidden="true" className={box} style={{ ...style, background, color: inkOn(background) }}>
        <Glyph size={2 * Math.round(size * 0.25)} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={cx(box, "bg-accent-soft font-semibold text-accent-text")} style={{ ...style, fontSize: Math.max(9, size * 0.36) }}>
      {name.trim().slice(0, 2).toUpperCase()}
    </span>
  );
}
