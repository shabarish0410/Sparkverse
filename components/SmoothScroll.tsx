"use client";

import { useEffect, useState, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ReactLenis, useLenis } from "lenis/react";

gsap.registerPlugin(ScrollTrigger);

function LenisScrollSync() {
  useLenis(ScrollTrigger.update);

  useEffect(() => {
    gsap.ticker.lagSmoothing(0);
    const frame = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(frame);
  }, []);

  return null;
}

export default function SmoothScroll({ children }: { children: ReactNode }) {
  const [useNativeScroll, setUseNativeScroll] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px), (pointer: coarse)");
    const sync = () => setUseNativeScroll(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Native hardware scrolling on phones/touch devices eliminates mobile scroll lag
  if (useNativeScroll) {
    return <>{children}</>;
  }

  return (
    <ReactLenis root options={{ lerp: 0.085, smoothWheel: true, syncTouch: false, overscroll: true }}>
      {children}
      <LenisScrollSync />
    </ReactLenis>
  );
}
