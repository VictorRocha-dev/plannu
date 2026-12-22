import type { ComponentType, ReactNode, SVGProps } from "react";

/** `linear` is the outline used across the app; `bold` is the filled drawing (active menu item, category bubbles). */
type IconProps = SVGProps<SVGSVGElement> & { size?: number; variant?: "linear" | "bold" };
export type IconType = ComponentType<IconProps>;

/** Builds an icon on Solar's 24 px grid. Custom icons use it too, so they take the same props. */
export function solarIcon(name: string, linear: ReactNode, bold: ReactNode): IconType {
  function Icon({ size = 24, variant = "linear", ...props }: IconProps) {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size} fill="none" {...props}>
        {variant === "bold" ? bold : linear}
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}
