import { cookies } from "next/headers";
import { demoUrl, publicSiteUrl, sourceUrl } from "@/config/public-links";
import { demoEnabled } from "@/server/demo";
import { Closing } from "./Closing";
import { Community } from "./Community";
import { Demo } from "./Demo";
import { Faq } from "./Faq";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { HeroBleed } from "./hero/HeroBleed";
import { HeroStage } from "./hero/HeroStage";
import { HeroSwitch } from "./hero/HeroSwitch";
import { HeroType } from "./hero/HeroType";
import { chooseHero, HERO_COOKIE } from "./hero/variants";
import { Host } from "./Host";
import { Month } from "./Month";
import { Organize } from "./Organize";
import { Prices } from "./Prices";
import { SmoothScroll } from "./SmoothScroll";
import { LANDING_DESCRIPTION } from "./metadata";
import { landingGraph } from "./structured-data";
import { Tour } from "./Tour";
import "./landing.css";

const HERO = { a: HeroBleed, b: HeroStage, c: HeroType };

/** What a signed-out visitor sees at "/". `hero` is what the address asks for, outside production only. */
export async function LandingPage({ nonce, hero: asked }: { nonce?: string; hero?: unknown }) {
  const hero = chooseHero(asked, (await cookies()).get(HERO_COOKIE)?.value);
  const Hero = HERO[hero];
  const source = sourceUrl();
  const data = landingGraph({ siteUrl: publicSiteUrl(), sourceUrl: source, description: LANDING_DESCRIPTION });
  return (
    <div id="topo" className="lp relative min-h-dvh bg-page text-ink">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
      <Header key={hero} source={source} startsOnNavy={hero === "b"} />
      <main id="conteudo">
        <Hero key={hero} source={source} />
        <Tour />
        <Organize />
        <Month />
        <Demo demo={demoUrl() ?? (demoEnabled() ? "/demo" : null)} />
        <Prices source={source} />
        <Host source={source} />
        <Community source={source} />
        <Faq />
        <Closing />
      </main>
      <Footer source={source} />
      <SmoothScroll />
      {process.env.NODE_ENV === "production" ? null : <HeroSwitch current={hero} />}
    </div>
  );
}
