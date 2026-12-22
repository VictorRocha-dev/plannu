"use client";

import { motion, useMotionValueEvent, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { useRef } from "react";
import { cx } from "@/lib/cx";
import { AppScreen } from "./AppScreen";
import { TOUR } from "./content";
import { TYPE, WRAP } from "./layout";
import { SCREENS } from "./screens";
import { captionAt, chapterAt, screenOpacity, shotAt, transformOf } from "./tour-camera";
import { tell } from "./yel/director";
import { Perch } from "./yel/Perch";

const CHAPTERS = TOUR.chapters;
/** Where Yel stands on the window, twice per chapter: once for each shot. */
const STANDS = [0.12, 0.78, 0.6, 0.84, 0.2, 0.46, 0.3, 0.66];
const SHOTS = CHAPTERS.map((chapter) => chapter.shots);

function Caption({ progress, index }: { progress: MotionValue<number>; index: number }) {
  const opacity = useTransform(progress, (p) => captionAt(p, index, CHAPTERS.length).opacity);
  const y = useTransform(progress, (p) => captionAt(p, index, CHAPTERS.length).y);
  const chapter = CHAPTERS[index];
  return (
    <motion.li style={{ opacity, y }} className="[grid-area:1/1]">
      <h3 className={TYPE.h3}>{chapter.title}</h3>
      <p className={cx(TYPE.body, "mt-3.5 text-(--lp-tour-muted)")}>{chapter.text}</p>
    </motion.li>
  );
}

function Screen({ progress, index }: { progress: MotionValue<number>; index: number }) {
  const opacity = useTransform(progress, (p) => screenOpacity(p, index, CHAPTERS.length));
  const chapter = CHAPTERS[index];
  return (
    <motion.div style={{ opacity }} className="[grid-area:1/1]">
      <AppScreen image={SCREENS[chapter.id].desktop} alt={chapter.alt} sizes="140vw" />
    </motion.div>
  );
}

/** The window stays on screen for the four chapters. One spring follows the scroll and everything else is read from it. */
export function TourStage() {
  const track = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const progress = useSpring(scrollYProgress, { stiffness: 160, damping: 34, mass: 0.6, restDelta: 0.00005 });
  const camera = useTransform(progress, (p) => transformOf(shotAt(p, SHOTS)));
  // Yel follows what is being shown: he goes to the side the camera went to, and nods at the parts that ran over.
  const seen = useRef(-1);
  useMotionValueEvent(progress, "change", (p) => {
    const { index, t } = chapterAt(p, CHAPTERS.length);
    const beat = index * 2 + (t > 0.54 ? 1 : 0);
    if (beat === seen.current) return;
    seen.current = beat;
    tell("tour", { to: STANDS[beat], act: beat === 1 ? "nod" : "look" });
  });
  return (
    <div ref={track} className="lp-tour-stage" style={{ height: `${CHAPTERS.length * 105 + 100}vh` }}>
      <div className="sticky top-0 flex h-dvh items-center pt-16">
        <div className={cx(WRAP, "grid grid-cols-[minmax(0,290px)_minmax(0,1fr)] items-center gap-12 min-[1800px]:grid-cols-[minmax(0,340px)_minmax(0,1fr)] min-[1800px]:gap-20")}>
          <ol className="grid items-center">
            {CHAPTERS.map((chapter, index) => (
              <Caption key={chapter.id} progress={progress} index={index} />
            ))}
          </ol>
          {/* As wide as the column, or as the height of the browser allows. */}
          <div className="relative w-full max-w-[calc((100dvh-190px)*1.6)] justify-self-end">
            <Perch id="tour" className="inset-x-4 bottom-full" size={68} start={0.12} hello="look" pace={150} />
            <div className="lp-window aspect-[1440/900]">
            <motion.div className="absolute top-0 left-0 grid w-[200%] origin-top-left will-change-transform" style={{ transform: camera }}>
              {CHAPTERS.map((chapter, index) => (
                <Screen key={chapter.id} progress={progress} index={index} />
              ))}
            </motion.div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
