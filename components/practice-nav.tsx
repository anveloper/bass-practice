"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { hrefOf, practices } from "@/lib/library";

// The first practice is a warm-up and the last one a sample; the songs sit between them.
export const PracticeNav = () => {
  const pathname = usePathname();
  const current = (href: string) => pathname === href || pathname === href.replace(/\/$/, "");
  return (
    <nav aria-label="연습 선택" className="flex flex-1 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
      {practices.map((practice, i) => {
        const href = hrefOf(practice);
        return (
          <Link
            key={practice.slug}
            href={href}
            aria-current={current(href) ? "page" : undefined}
            className={`flex-none rounded-[7px] px-[9px] py-1.5 font-semibold hover:bg-[#dae5f6] hover:text-[#122c56] aria-[current=page]:bg-[#d6e5ff] aria-[current=page]:text-[#0b48b8] ${
              i === 0
                ? "relative mr-3 after:absolute after:top-[9px] after:-right-[9px] after:h-5 after:border-r after:border-[#bdc8d7]"
                : ""
            }`}
          >
            {practice.label}
          </Link>
        );
      })}
    </nav>
  );
};
