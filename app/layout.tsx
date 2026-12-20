import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Metronome } from "@/components/metronome";
import { PracticeNav } from "@/components/practice-nav";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "베이스 연습실", template: "%s · 베이스 연습실" },
};

const RootLayout = ({ children }: Readonly<{ children: ReactNode }>) => (
  <html lang="ko">
    <body>
      <header className="relative flex items-center gap-3 bg-[#152843] px-[clamp(6px,1vw,16px)] py-1 text-white">
        <PracticeNav />
        <Metronome />
      </header>
      <main>{children}</main>
      <footer className="px-[clamp(6px,1vw,16px)] py-1 text-right text-xs text-[#51637c]">
        alphaTab 1.9.0 (MPL-2.0) · Bravura (SIL OFL)
      </footer>
    </body>
  </html>
);

export default RootLayout;
