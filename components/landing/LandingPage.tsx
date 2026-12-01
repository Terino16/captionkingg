"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { AccountMenu } from "@/components/account/AccountMenu";
import { KingMark } from "@/components/brand/KingMark";
import { cn } from "@/lib/utils";
import { ReelStrips } from "./ReelStrips";
import "./landing.css";

function useLandingEffects() {
  useEffect(() => {
    const previous = document.body.style.backgroundColor;
    document.body.style.backgroundColor = "#f4f0e6";
    return () => {
      document.body.style.backgroundColor = previous;
    };
  }, []);
}

function SlideText({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn("relative block overflow-hidden leading-[1.2]", className)}>
      <span className="block transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/slide:-translate-y-full">
        {text}
      </span>
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 block translate-y-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/slide:translate-y-0"
      >
        {text}
      </span>
    </span>
  );
}

function Rise({ delay, children }: { delay: number; children: ReactNode }) {
  return (
    <span className="lk-mask">
      <span className="lk-rise inline-block" style={{ animationDelay: `${delay}ms` }}>
        {children}
      </span>
    </span>
  );
}

function ColoredWord({
  word,
  colorAt,
  color,
}: {
  word: string;
  colorAt: number;
  color: string;
}) {
  return (
    <>
      {word.split("").map((char, index) =>
        index === colorAt ? (
          <span key={index} style={{ color }}>
            {char}
          </span>
        ) : (
          <span key={index}>{char}</span>
        ),
      )}
    </>
  );
}

export function LandingPage({ fontVariable }: { fontVariable: string }) {
  useLandingEffects();

  return (
    <div className={cn("lk-root lk-play relative flex min-h-dvh flex-col", fontVariable)}>
      <ReelStrips />
      <header className="relative z-20 grid grid-cols-[1fr_auto_1fr] items-center px-5 pt-5 sm:px-8 sm:pt-7 lg:px-10">
        <span aria-hidden />
        <a href="#top" aria-label="Caption King" className="justify-self-center">
          <KingMark className="h-10 w-auto sm:h-12" />
        </a>
        <div className="flex items-center justify-self-end gap-2">
          <AccountMenu />
          <Link
            href="/projects"
            className="group/slide inline-flex h-11 items-center rounded-full bg-[#b7dff6] px-4 text-[11px] font-semibold tracking-[0.16em] uppercase transition-[background-color,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:bg-[#9ed4f4]"
          >
            <SlideText text="Get started" />
          </Link>
        </div>
      </header>

      <main id="top" className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-16 text-center">
        <h1 className="lk-serif text-[clamp(2.6rem,8.4vw,6.85rem)] leading-[1.02] tracking-[-0.045em]">
          <span className="block">
            <Rise delay={40}>We</Rise> <Rise delay={120}>Make</Rise>{" "}
            <Rise delay={200}>
              <ColoredWord word="Boring" colorAt={1} color="#7ec8ea" />
            </Rise>
          </span>
          <span className="mt-[0.04em] block">
            <Rise delay={300}>Reels</Rise>{" "}
            <Rise delay={390}>
              <ColoredWord word="Interesting" colorAt={2} color="#f4a3c6" />
            </Rise>
          </span>
        </h1>
        <p className="lk-track mt-8 text-[11px] font-medium text-black/75 uppercase sm:mt-10 sm:text-[13px]">
          <span className="block whitespace-nowrap">Unique caption styles, brand fonts,</span>
          <span className="block whitespace-nowrap">and reels people actually finish</span>
        </p>
      </main>
    </div>
  );
}
