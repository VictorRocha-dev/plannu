// Draws the preview pictures that social networks, chats and search engines show when the address is shared:
// public/brand/plannu-og.png (1200 by 630, "summary_large_image") and plannu-og-square.png (1200 by 1200).
// Run with `npm run og`. The text is set in Figtree (SIL OFL, see fonts/OFL-Figtree.txt) and the screen is the real one
// the landing page already carries (taken by scripts/landing-screens.mjs), so a new picture of the app only needs a re-run.
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { ImageResponse } from "next/dist/compiled/@vercel/og/index.node.js";

const NAVY = "#101E4C";
const ORANGE = "#F06424";
const SOFT = "#AEBDF3";
const font = (name, weight) => ({ name: "Figtree", data: readFileSync(`scripts/fonts/Figtree-${name}.ttf`), weight, style: "normal" });
const fonts = [font("Regular", 400), font("SemiBold", 600), font("Bold", 700)];

const asData = (buffer, type) => `data:${type};base64,${buffer.toString("base64")}`;
const logo = asData(readFileSync("public/brand/plannu-logo.svg"), "image/svg+xml");
// The dark overview, cut down: the picture is shown at most 760 pixels wide, so 1520 is crisp on every screen.
const screen = async (width) => asData(await sharp("src/features/landing/screens/overview-dark.webp").resize({ width }).jpeg({ quality: 82 }).toBuffer(), "image/jpeg");

const h = (type, style, children, props = {}) => ({ type, props: { style: { display: "flex", ...style }, children, ...props } });
const img = (src, style) => ({ type: "img", props: { src, style } });

const pill = (text) =>
  h("div", { alignItems: "center", gap: 10, padding: "9px 20px", borderRadius: 999, border: `2px solid ${ORANGE}`, color: "#FFFFFF", fontSize: 24, fontWeight: 600, letterSpacing: 0.2 }, [
    h("div", { width: 12, height: 12, borderRadius: 999, background: ORANGE }, ""),
    text,
  ]);

/** A window of the app, a little cut off by the edge of the picture. */
const windowOf = (src, width, style) =>
  h("div", { position: "absolute", width, borderRadius: 22, overflow: "hidden", border: "2px solid #3A4C8C", boxShadow: "0 30px 80px rgba(0,0,0,0.45)", ...style }, [img(src, { width, height: Math.round((width * 1800) / 2880) })]);

async function wide() {
  const root = h("div", { position: "relative", width: 1200, height: 630, background: NAVY, fontFamily: "Figtree", color: "#FFFFFF" }, [
    h("div", { position: "absolute", left: 72, top: 64, flexDirection: "column" }, [img(logo, { width: 232, height: 75 })]),
    h("div", { position: "absolute", left: 72, top: 200, flexDirection: "column", width: 480 }, [
      h("div", { fontSize: 54, fontWeight: 700, lineHeight: 1.06, letterSpacing: -1.5, flexDirection: "column" }, [h("div", {}, "O dinheiro é seu."), h("div", {}, "O código também.")]),
      h("div", { marginTop: 26, fontSize: 26, color: SOFT, lineHeight: 1.3 }, "Contas, cartões, orçamento e investimentos."),
      h("div", { marginTop: 34 }, [pill("Open source · AGPL-3.0")]),
    ]),
    windowOf(await screen(1400), 680, { left: 600, top: 150, transform: "rotate(-0.001deg)" }),
  ]);
  return render(root, 1200, 630, "public/brand/plannu-og.png");
}

async function square() {
  const root = h("div", { position: "relative", width: 1200, height: 1200, background: NAVY, fontFamily: "Figtree", color: "#FFFFFF" }, [
    h("div", { position: "absolute", left: 80, top: 80 }, [img(logo, { width: 260, height: 84 })]),
    h("div", { position: "absolute", left: 80, top: 214, flexDirection: "column", width: 1040 }, [
      h("div", { fontSize: 92, fontWeight: 700, lineHeight: 1.03, letterSpacing: -3, flexDirection: "column" }, [h("div", {}, "O dinheiro é seu."), h("div", {}, "O código também.")]),
      h("div", { marginTop: 28, fontSize: 34, color: SOFT }, "Finanças pessoais de código aberto."),
      h("div", { marginTop: 36 }, [pill("Open source · AGPL-3.0")]),
    ]),
    windowOf(await screen(2000), 1000, { left: 100, top: 700 }),
  ]);
  return render(root, 1200, 1200, "public/brand/plannu-og-square.png");
}

async function render(root, width, height, file) {
  const raw = Buffer.from(await new ImageResponse(root, { width, height, fonts }).arrayBuffer());
  // A palette keeps the file light; the picture is flat colour plus one screenshot.
  const out = await sharp(raw).png({ palette: true, quality: 92, effort: 10, colours: 256 }).toBuffer();
  writeFileSync(file, out);
  console.log(`${file}: ${width}x${height}, ${(out.length / 1024).toFixed(0)} KB`);
}

await wide();
await square();

// The icons the web manifest names: Yel on navy. The "maskable" one keeps Yel inside the safe circle (80% of the side),
// so Android can crop it to any shape; the others fill the square with a little margin.
async function icons() {
  const yel = readFileSync("src/app/icon.svg");
  const make = async (size, fraction, file) => {
    const inner = Math.round(size * fraction);
    const art = await sharp(yel, { density: 600 }).resize({ height: inner, fit: "inside" }).png().toBuffer();
    await sharp({ create: { width: size, height: size, channels: 4, background: NAVY } }).composite([{ input: art, gravity: "centre" }]).png({ palette: true }).toFile(file);
    console.log(`${file}: ${size}x${size}`);
  };
  await make(192, 0.62, "public/brand/icon-192.png");
  await make(512, 0.62, "public/brand/icon-512.png");
  await make(512, 0.5, "public/brand/icon-maskable-512.png");
}

await icons();
