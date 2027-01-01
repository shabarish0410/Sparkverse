"use client";

import { useLayoutEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export default function ScrollDirector() {
  useLayoutEffect(() => {
    const context = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>("[data-story-reveal]").forEach((element) => {
        gsap.fromTo(
          element,
          { opacity: 0, y: 20 },
          {
            opacity: 1,
            y: 0,
            duration: 0.72,
            ease: "power3.out",
            scrollTrigger: { trigger: element, start: "top 86%", once: true },
          },
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-scroll-visual]").forEach((element) => {
        gsap.fromTo(
          element,
          { opacity: 0.65, scale: 1.03 },
          {
            opacity: 1,
            scale: 1,
            duration: 0.72,
            ease: "power2.out",
            scrollTrigger: { trigger: element, start: "top 90%", once: true },
          },
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-parallax-layers]").forEach((triggerElement) => {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: triggerElement,
            start: "0% 0%",
            end: "100% 0%",
            scrub: 0,
          },
        });

        const layers = [
          { layer: "1", yPercent: 60 },
          { layer: "2", yPercent: 40 },
          { layer: "3", yPercent: 24 },
          { layer: "4", yPercent: 12 },
        ];

        layers.forEach((layerObj, idx) => {
          const targets = triggerElement.querySelectorAll(`[data-parallax-layer="${layerObj.layer}"]`);
          if (targets.length === 0) return;
          tl.to(
            targets,
            {
              yPercent: layerObj.yPercent,
              ease: "none",
            },
            idx === 0 ? undefined : "<",
          );
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((element) => {
        gsap.to(element, {
          yPercent: -10,
          ease: "none",
          scrollTrigger: {
            trigger: element.closest("section") ?? element,
            start: "top bottom",
            end: "bottom top",
            scrub: 0.8,
          },
        });
      });
    });

    const frame = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => {
      cancelAnimationFrame(frame);
      context.revert();
    };
  }, []);

  return null;
}
