import type { ClassKey } from "keycloakify/login";
import { fieldBoxClasses, hintClasses, errorClasses, labelClasses } from "@/components/ui/fieldStyles";

// Keycloakify's pages (register, info, error, logout-confirm and every page we do not redraw) style themselves through these keys.
// Mapping them onto the web app's own classes keeps those pages looking like the rest, with Keycloak's PatternFly CSS turned off.
export const classes = {
  kcFormGroupClass: "mt-4 flex flex-col gap-1.5",
  kcFormGroupErrorClass: "",
  kcLabelWrapperClass: "",
  kcLabelClass: labelClasses,
  kcInputWrapperClass: "",
  kcInputClass: fieldBoxClasses({ className: "h-11 px-3.5" }),
  kcInputGroup: "relative flex",
  kcInputErrorMessageClass: errorClasses,
  kcInputHelperTextBeforeClass: hintClasses,
  kcInputHelperTextAfterClass: hintClasses,
  kcFormClass: "flex flex-col",
  kcFormOptionsClass: "mt-4 flex items-center justify-between text-[14px]",
  kcFormOptionsWrapperClass: "",
  kcFormSettingClass: "mt-4",
  kcFormButtonsClass: "mt-6 flex flex-col gap-3",
  kcFormButtonsWrapperClass: "",
  kcButtonClass: "inline-flex h-12 w-full items-center justify-center rounded-xl px-6 text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
  kcButtonPrimaryClass: "bg-accent text-on-accent hover:bg-accent-hover",
  kcButtonDefaultClass: "",
  kcButtonBlockClass: "w-full",
  kcButtonLargeClass: "",
  kcCheckClass: "flex items-start gap-3",
  kcCheckLabelClass: "text-[14px] text-ink",
  kcCheckInputClass: "mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]",
  kcInputClassCheckbox: "flex items-start gap-3",
  kcInputClassCheckboxInput: "mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]",
  kcInputClassCheckboxLabel: "text-[14px] text-ink",
  kcSignUpClass: "mt-6 text-center text-[14px]",
  kcInfoAreaClass: "",
  kcInfoAreaWrapperClass: "",
  kcContentWrapperClass: "",
  kcSrOnlyClass: "sr-only",
} satisfies { [key in ClassKey]?: string };
