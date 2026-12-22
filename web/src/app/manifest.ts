import type { MetadataRoute } from "next";
import { brand } from "@/config/brand";

/** What a phone needs to install the app on the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${brand.name}: finanças pessoais`,
    short_name: brand.name,
    description: brand.description,
    lang: "pt-BR",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: brand.themeColor,
    categories: ["finance", "productivity"],
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
