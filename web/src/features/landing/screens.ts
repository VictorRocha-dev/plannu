import type { StaticImageData } from "next/image";
import billDark from "./screens/bill-dark.webp";
import billLight from "./screens/bill-light.webp";
import billPhoneDark from "./screens/bill-phone-dark.webp";
import billPhoneLight from "./screens/bill-phone-light.webp";
import budgetDark from "./screens/budget-dark.webp";
import budgetLight from "./screens/budget-light.webp";
import budgetPhoneDark from "./screens/budget-phone-dark.webp";
import budgetPhoneLight from "./screens/budget-phone-light.webp";
import investmentsDark from "./screens/investments-dark.webp";
import investmentsLight from "./screens/investments-light.webp";
import investmentsPhoneDark from "./screens/investments-phone-dark.webp";
import investmentsPhoneLight from "./screens/investments-phone-light.webp";
import overviewDark from "./screens/overview-dark.webp";
import overviewLight from "./screens/overview-light.webp";
import overviewPhoneDark from "./screens/overview-phone-dark.webp";
import overviewPhoneLight from "./screens/overview-phone-light.webp";
import reportsDark from "./screens/reports-dark.webp";
import reportsLight from "./screens/reports-light.webp";
import reserveDark from "./screens/reserve-dark.webp";
import reserveLight from "./screens/reserve-light.webp";
import reservePhoneDark from "./screens/reserve-phone-dark.webp";
import reservePhoneLight from "./screens/reserve-phone-light.webp";
import transactionsDark from "./screens/transactions-dark.webp";
import transactionsLight from "./screens/transactions-light.webp";

// Pictures of the real app with the example account, taken by scripts/landing-screens.mjs. Never edit them by hand.

export type Themed = { light: StaticImageData; dark: StaticImageData };
export type ScreenId = "overview" | "budget" | "reserve" | "bill" | "investments";

export const SCREENS: Record<ScreenId, { desktop: Themed; phone: Themed }> & Record<"transactions" | "reports", { desktop: Themed }> = {
  transactions: { desktop: { light: transactionsLight, dark: transactionsDark } },
  reports: { desktop: { light: reportsLight, dark: reportsDark } },
  overview: { desktop: { light: overviewLight, dark: overviewDark }, phone: { light: overviewPhoneLight, dark: overviewPhoneDark } },
  budget: { desktop: { light: budgetLight, dark: budgetDark }, phone: { light: budgetPhoneLight, dark: budgetPhoneDark } },
  reserve: { desktop: { light: reserveLight, dark: reserveDark }, phone: { light: reservePhoneLight, dark: reservePhoneDark } },
  bill: { desktop: { light: billLight, dark: billDark }, phone: { light: billPhoneLight, dark: billPhoneDark } },
  investments: { desktop: { light: investmentsLight, dark: investmentsDark }, phone: { light: investmentsPhoneLight, dark: investmentsPhoneDark } },
};
