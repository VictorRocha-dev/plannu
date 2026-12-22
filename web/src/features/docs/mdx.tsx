import { Accordion, Accordions } from "fumadocs-ui/components/accordion";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";

/** What a docs page may use besides Markdown: cards, callouts, steps, tabs and accordions. Code blocks come with a copy button. */
export function getMDXComponents(components?: MDXComponents) {
  return { ...defaultMdxComponents, Accordion, Accordions, Step, Steps, Tab, Tabs, ...components } satisfies MDXComponents;
}
