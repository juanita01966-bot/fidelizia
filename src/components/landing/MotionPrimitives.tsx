'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'framer-motion';

export const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

interface RevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}

export function RevealSection({
  children,
  className,
  delay = 0,
  y = 20,
}: RevealSectionProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.55, delay, ease: EASE_EDITORIAL }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Spotlight ambiental en tono champagne (#d4a373) movido exclusivamente en GPU
 * vía requestAnimationFrame + translate3d. Se desactiva en dispositivos táctiles
 * (pointer: coarse) o con prefers-reduced-motion.
 */
export function AmbientSpotlightGlow() {
  const prefersReduced = useReducedMotion();
  const spotRef = useRef<HTMLDivElement | null>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (prefersReduced || typeof window === 'undefined') {
      setEnabled(false);
      return;
    }

    const coarseQuery = window.matchMedia('(pointer: coarse)');
    if (coarseQuery.matches) {
      setEnabled(false);
      return;
    }

    setEnabled(true);

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.32;
    let currentX = targetX;
    let currentY = targetY;
    let rafId = 0;

    const handlePointerMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
    };

    const tick = () => {
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      if (spotRef.current) {
        spotRef.current.style.transform = `translate3d(${currentX - 340}px, ${currentY - 340}px, 0)`;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.cancelAnimationFrame(rafId);
    };
  }, [prefersReduced]);

  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      <div
        ref={spotRef}
        className="w-[680px] h-[680px] rounded-full will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(212, 163, 115, 0.06) 0%, rgba(212, 163, 115, 0.025) 38%, rgba(212, 163, 115, 0) 70%)',
        }}
      />
    </div>
  );
}

interface Tilt3DCardProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
}

/**
 * Wrapper Tilt 3D acelerado por GPU (0 re-renders en mousemove) con reflejo
 * especular champagne vía useMotionTemplate.
 */
export function Tilt3DCard({
  children,
  className = '',
  maxTilt = 7,
}: Tilt3DCardProps) {
  const prefersReduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [isTouch, setIsTouch] = useState(false);

  const rotateXRaw = useMotionValue(0);
  const rotateYRaw = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const glareOpacityRaw = useMotionValue(0);

  const springConfig = { stiffness: 280, damping: 26, mass: 0.6 };
  const rotateX = useSpring(rotateXRaw, springConfig);
  const rotateY = useSpring(rotateYRaw, springConfig);
  const glareOpacity = useSpring(glareOpacityRaw, { stiffness: 220, damping: 28 });

  const specularBg = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(233, 196, 154, 0.16) 0%, rgba(212, 163, 115, 0.05) 34%, transparent 66%)`;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsTouch(window.matchMedia('(pointer: coarse)').matches);
    }
  }, []);

  const disabled = Boolean(prefersReduced) || isTouch;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disabled || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    rotateXRaw.set((0.5 - py) * maxTilt * 2);
    rotateYRaw.set((px - 0.5) * maxTilt * 2);
    glareX.set(px * 100);
    glareY.set(py * 100);
    glareOpacityRaw.set(1);
  };

  const handleMouseLeave = () => {
    rotateXRaw.set(0);
    rotateYRaw.set(0);
    glareOpacityRaw.set(0);
  };

  if (disabled) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div style={{ perspective: 1100 }} className={className}>
      <motion.div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
        }}
        className="relative will-change-transform"
      >
        {children}
        <motion.div
          aria-hidden="true"
          style={{
            background: specularBg,
            opacity: glareOpacity,
          }}
          className="pointer-events-none absolute inset-0 rounded-[24px] z-20"
        />
      </motion.div>
    </div>
  );
}
