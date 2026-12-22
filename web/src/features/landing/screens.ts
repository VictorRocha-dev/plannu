import type { StaticImageData } from "next/image";
import overviewDark from "./screens/overview-dark.webp";
import overviewLight from "./screens/overview-light.webp";
import overviewPhoneDark from "./screens/overview-phone-dark.webp";
import overviewPhoneLight from "./screens/overview-phone-light.webp";
import reportsDark from "./screens/reports-dark.webp";
import reportsLight from "./screens/reports-light.webp";

// Pictures of the real app with the example account, taken by scripts/landing-screens.mjs. Never edit them by hand.

export type Themed = { light: StaticImageData; dark: StaticImageData };

export const SCREENS = {
  overview: { desktop: { light: overviewLight, dark: overviewDark }, phone: { light: overviewPhoneLight, dark: overviewPhoneDark } },
  reports: { desktop: { light: reportsLight, dark: reportsDark } },
} satisfies Record<string, { desktop: Themed; phone?: Themed }>;
