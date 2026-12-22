import { BriefcaseIcon, CarIcon, FamilyIcon, HeartPulseIcon, HouseIcon, ShapesIcon, type IconType } from "@/components/icons";
import type { WithdrawReason } from "@/domain/reserve";

/** Why money left the reserve. */
export const REASONS: Record<WithdrawReason, { label: string; icon: IconType }> = {
  health: { label: "Saúde", icon: HeartPulseIcon },
  car: { label: "Carro", icon: CarIcon },
  home: { label: "Casa", icon: HouseIcon },
  job: { label: "Trabalho", icon: BriefcaseIcon },
  family: { label: "Família", icon: FamilyIcon },
  other: { label: "Outro", icon: ShapesIcon },
};
