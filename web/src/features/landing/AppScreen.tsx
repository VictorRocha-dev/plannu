import Image from "next/image";
import { cx } from "@/lib/cx";
import type { Themed } from "./screens";

/**
 * One picture of the app, in the theme of the page. Both are in the HTML and CSS shows one; being lazy, the hidden one is never
 * downloaded. `first` is for the picture on the first screen of the page.
 */
export function AppScreen({ image, alt, sizes, className, first = false }: { image: Themed; alt: string; sizes: string; className?: string; first?: boolean }) {
  const priority = first ? "high" : undefined;
  return (
    <>
      <Image src={image.light} alt={alt} sizes={sizes} fetchPriority={priority} draggable={false} className={cx("block h-auto w-full dark:hidden", className)} />
      <Image src={image.dark} alt={alt} sizes={sizes} fetchPriority={priority} draggable={false} className={cx("hidden h-auto w-full dark:block", className)} />
    </>
  );
}
