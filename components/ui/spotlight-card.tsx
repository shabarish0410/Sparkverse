"use client";

import type { HTMLAttributes, MouseEvent, ReactNode } from "react";

interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
}

/**
 * 21st.dev-inspired Spotlight Card — smooth mouse-tracking radial surface glow
 * driven strictly by CSS custom properties (--spot-x / --spot-y). No image or
 * logo overlays, adapts cleanly to both dark and light themes.
 */
export function SpotlightCard({
  children,
  className = "",
  onMouseMove,
  ...props
}: SpotlightCardProps) {
  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
    onMouseMove?.(event);
  };

  return (
    <div
      className={`spotlight-card${className ? ` ${className}` : ""}`}
      onMouseMove={handleMove}
      {...props}
    >
      {children}
    </div>
  );
}
