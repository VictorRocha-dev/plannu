import { categoryIcon } from "@/config/category-icons";

/** The symbol of a category icon key, in the current text color. */
export function CategoryGlyph({ icon, size }: { icon: string | null | undefined; size: number }) {
  const { Icon } = categoryIcon(icon);
  return <Icon aria-hidden="true" size={size} variant="bold" />;
}
