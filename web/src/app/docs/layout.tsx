import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import type { ReactNode } from "react";
import { docsLayoutOptions, docsSidebarFooter } from "@/features/docs/layout-options";
import { source } from "@/features/docs/source";
import { translations } from "@/features/docs/translations";

/**
 * /docs: public documentation, with a frame of its own (no app menu: see BARE in AppShell). The theme belongs to the app,
 * so next-themes stays off; search answers from this server (docs/api/search), no outside service.
 */
export default function DocsRootLayout({ children }: { children: ReactNode }) {
  return (
    <RootProvider theme={{ enabled: false }} search={{ options: { api: "/docs/api/search" } }} i18n={{ locale: "pt", translations }}>
      <DocsLayout tree={source.getPageTree()} sidebar={{ footer: docsSidebarFooter }} {...docsLayoutOptions}>
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
