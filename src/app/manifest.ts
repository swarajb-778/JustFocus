import type { MetadataRoute } from "next";

/** Lets phones install JustFocus; iPhones only show notifications once it is. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "JustFocus",
    short_name: "JustFocus",
    description: "Focus timer, tasks, ambient sounds and stats in one calm place.",
    start_url: "/",
    display: "standalone",
    background_color: "#050509",
    theme_color: "#050509",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
