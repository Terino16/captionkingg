import type { Metadata } from "next";
import { Instrument_Serif } from "next/font/google";
import { LandingPage } from "@/components/landing/LandingPage";

const display = Instrument_Serif({
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--font-landing",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Caption King",
  description:
    "We make boring reels interesting. Unique caption styles, brand fonts, and finished reels.",
};

export default function Home() {
  return <LandingPage fontVariable={display.variable} />;
}
