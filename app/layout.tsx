import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { LiveMotion } from "@/components/live-motion";
import "./globals.css";

const body = Figtree({ variable: "--font-body", subsets: ["latin"], weight: ["400", "500", "600"] });
const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Join Wattlebrook Fitness",
  description: "Join Wattlebrook Fitness online: pick a membership, pay your first week, get your door code in minutes. A working demo by Zeki.",
  icons: { icon: "/favicon.svg" },
};

// Edge to edge on phones, with the keyboard shrinking the layout instead of covering it.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#ecebe7",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} h-full antialiased`}>
      <body className="min-h-full font-sans text-[16px] leading-relaxed">
        <LiveMotion />
        {children}
      </body>
    </html>
  );
}
