import { demoUrl, publicSiteUrl, sourceUrl } from "@/config/public-links";
import { demoEnabled } from "@/server/demo";
import { Closing } from "./Closing";
import { Community } from "./Community";
import { Demo } from "./Demo";
import { Faq } from "./Faq";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Hero } from "./hero/Hero";
import { Host } from "./Host";
import { MapSection } from "./map/MapSection";
import { Month } from "./Month";
import { Organize } from "./Organize";
import { Prices } from "./Prices";
import { SmoothScroll } from "./SmoothScroll";
import { LANDING_DESCRIPTION } from "./metadata";
import { landingGraph } from "./structured-data";
import "./landing.css";

/** What a signed-out visitor sees at "/". */
export function LandingPage({ nonce }: { nonce?: string }) {
  const source = sourceUrl();
  const demo = demoUrl() ?? (demoEnabled() ? "/demo" : null);
  const data = landingGraph({ siteUrl: publicSiteUrl(), sourceUrl: source, description: LANDING_DESCRIPTION });
  return (
    <div id="topo" className="lp relative min-h-dvh bg-page text-ink">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
      <Header source={source} />
      <main id="conteudo">
        <Hero demo={demo} />
        <MapSection />
        <Demo demo={demo} />
        <Organize />
        <Month />
        <Prices source={source} />
        <Host source={source} />
        <Community source={source} />
        <Faq />
        <Closing />
      </main>
      <Footer source={source} />
      <SmoothScroll />
    </div>
  );
}
