import type { Metadata, Viewport } from "next";
import {
  Caveat,
  Chakra_Petch,
  Cormorant_Garamond,
  Fredoka,
  Inter,
  Nunito,
  Orbitron,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Space_Grotesk,
  Syne,
} from "next/font/google";
import { FIRST_PAINT_SCRIPT } from "@/features/themes/firstPaint";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-nunito",
  display: "swap",
});

const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-fredoka",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair-display",
  display: "swap",
});

const cormorantGaramond = Cormorant_Garamond({
  subsets: ["latin"],
  variable: "--font-cormorant-garamond",
  display: "swap",
});

const chakraPetch = Chakra_Petch({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-chakra-petch",
  display: "swap",
});

const syne = Syne({
  subsets: ["latin"],
  variable: "--font-syne",
  display: "swap",
});

const orbitron = Orbitron({
  subsets: ["latin"],
  variable: "--font-orbitron",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-caveat",
  display: "swap",
});

const fontVariablesClassName = [
  plusJakartaSans.variable,
  inter.variable,
  nunito.variable,
  fredoka.variable,
  spaceGrotesk.variable,
  playfairDisplay.variable,
  cormorantGaramond.variable,
  chakraPetch.variable,
  syne.variable,
  orbitron.variable,
  caveat.variable,
].join(" ");

export const metadata: Metadata = {
  title: "JustFocus — Calm Focus Dashboard & Pomodoro Workspace",
  description:
    "A calm, customizable focus workspace with Pomodoro, Countdown, Stopwatch, Animedoro, 52/17, and Task ETA timers, 96 themes, layered ambient soundscapes, tasks, notepad, stats, and shared rooms.",
};

export const viewport: Viewport = {
  themeColor: "#050509",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={fontVariablesClassName}
      data-theme-tone="dark"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIRST_PAINT_SCRIPT }} />
      </head>
      <body className="antialiased selection:bg-[#7432ff]/40 selection:text-white">
        {children}
      </body>
    </html>
  );
}
