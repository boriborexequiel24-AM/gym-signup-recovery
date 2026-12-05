import type { Metadata } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";

const body = Barlow({ variable: "--font-body", subsets: ["latin"], weight: ["400", "500", "600"] });
const display = Barlow_Condensed({ variable: "--font-display", subsets: ["latin"], weight: ["600", "700"] });

export const metadata: Metadata = {
  title: "Wattlebrook Fitness | Signup recovery demo",
  description:
    "A working demo of a gym signup that survives a membership system outage: no lost or duplicate payments, automatic recovery, instant alerts. Built by Zeki.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} h-full antialiased`}>
      <body className="min-h-full font-sans text-[16px] leading-relaxed">{children}</body>
    </html>
  );
}
