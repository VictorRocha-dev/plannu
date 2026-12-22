import { createRelativeLink } from "fumadocs-ui/mdx";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicMetadata } from "@/features/landing/metadata";
import { getMDXComponents } from "@/features/docs/mdx";
import { source } from "@/features/docs/source";

type Props = { params: Promise<{ slug?: string[] }> };

export default async function DocsPageRoute({ params }: Props) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const { body: Content, toc } = await page.data.load();
  return (
    <DocsPage toc={toc}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription className="mb-4">{page.data.description}</DocsDescription>
      <DocsBody>
        <Content components={getMDXComponents({ a: createRelativeLink(source, page) })} />
      </DocsBody>
    </DocsPage>
  );
}

export function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  return publicMetadata({ title: page.data.title, description: page.data.description ?? "Documentação do Plannu.", path: page.url });
}
