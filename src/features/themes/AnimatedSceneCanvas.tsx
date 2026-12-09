"use client";

import { useEffect, useRef, useState } from "react";
import type { AnimatedSceneEffect } from "@/types";

export interface AnimatedSceneCanvasProps {
  /** Atmospheric world effect (`rain`, `embers`, or `snow`). */
  effect: AnimatedSceneEffect;
  /** Disables live animation (e.g. `settings.extras.noAnimatedThemes`). */
  paused?: boolean;
  /** Optional element ID (e.g. `bg-canvas`). */
  id?: string;
  className?: string;
}

interface RainDrop {
  x: number;
  y: number;
  length: number;
  speed: number;
  depth: number; // 0 (far) .. 1 (near)
  opacity: number;
  warm: boolean;
}

interface MistOrb {
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  opacity: number;
  hue: "violet" | "cyan" | "amber";
}

interface EmberParticle {
  x: number;
  y: number;
  radius: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  life: number;
  maxLife: number;
  temperature: number; // 0 (deep orange) .. 1 (bright gold)
}

interface SnowFlake {
  x: number;
  y: number;
  radius: number;
  vy: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  opacity: number;
  depth: number;
}

function queryReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function createRainState(width: number, height: number): {
  drops: RainDrop[];
  mists: MistOrb[];
} {
  const dropCount = Math.min(130, Math.max(55, Math.round((width * height) / 14000)));
  const drops: RainDrop[] = Array.from({ length: dropCount }, (_, i) => {
    const depth = (i % 10) / 10;
    return {
      x: Math.random() * (width + 180) - 90,
      y: Math.random() * height,
      length: 14 + depth * 32,
      speed: 360 + depth * 520,
      depth,
      opacity: 0.14 + depth * 0.34,
      warm: i % 5 === 0,
    };
  });

  const hues: Array<MistOrb["hue"]> = ["violet", "cyan", "amber"];
  const mists: MistOrb[] = Array.from({ length: 6 }, (_, i) => ({
    x: Math.random() * width,
    y: Math.random() * height,
    radius: Math.max(width, height) * (0.16 + (i % 3) * 0.06),
    vx: (i % 2 === 0 ? 1 : -1) * (6 + i * 2),
    vy: 3 + (i % 3) * 2,
    opacity: 0.055 + (i % 3) * 0.015,
    hue: hues[i % hues.length],
  }));

  return { drops, mists };
}

function spawnEmber(width: number, height: number, randomY = false): EmberParticle {
  // Concentrate emission near bottom center hearth with gentle horizontal spread
  const spread = (Math.random() - 0.5) * width * 0.65;
  const maxLife = 3.2 + Math.random() * 4.4;
  return {
    x: width * 0.5 + spread,
    y: randomY ? Math.random() * height : height * (0.86 + Math.random() * 0.18),
    radius: 1.1 + Math.random() * 3.1,
    vy: 28 + Math.random() * 68,
    vx: (Math.random() - 0.5) * 14,
    swayAmp: 10 + Math.random() * 26,
    swayFreq: 0.8 + Math.random() * 1.6,
    phase: Math.random() * Math.PI * 2,
    life: randomY ? Math.random() * maxLife : 0,
    maxLife,
    temperature: Math.random(),
  };
}

function createEmberState(width: number, height: number): EmberParticle[] {
  const count = Math.min(85, Math.max(40, Math.round((width * height) / 20000)));
  return Array.from({ length: count }, () => spawnEmber(width, height, true));
}

function createSnowState(width: number, height: number): SnowFlake[] {
  const count = Math.min(130, Math.max(55, Math.round((width * height) / 14500)));
  return Array.from({ length: count }, (_, i) => {
    const depth = (i % 12) / 12;
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 1.1 + depth * 3.8,
      vy: 18 + depth * 46,
      swayAmp: 8 + depth * 20,
      swayFreq: 0.45 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.22 + depth * 0.56,
      depth,
    };
  });
}

export function AnimatedSceneCanvas({
  effect,
  paused = false,
  id,
  className = "",
}: AnimatedSceneCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] =
    useState<boolean>(queryReducedMotion);
  const [isDocumentHidden, setIsDocumentHidden] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.visibilityState === "hidden"
      : false
  );

  const isAnimationDisabled = paused || prefersReducedMotion;
  const isEffectivelyPaused = isAnimationDisabled || isDocumentHidden;
  const isPausedRef = useRef(isEffectivelyPaused);
  isPausedRef.current = isEffectivelyPaused;

  // Watch prefers-reduced-motion
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = () => setPrefersReducedMotion(media.matches);
    handleChange();
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", handleChange);
      return () => media.removeEventListener("change", handleChange);
    }
    media.addListener(handleChange);
    return () => media.removeListener(handleChange);
  }, []);

  // Watch tab visibility
  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleVisibility = () => {
      setIsDocumentHidden(document.visibilityState === "hidden");
    };
    handleVisibility();
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    if (isAnimationDisabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    let width = Math.max(1, canvas.clientWidth || window.innerWidth || 1280);
    let height = Math.max(1, canvas.clientHeight || window.innerHeight || 720);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let rainState = effect === "rain" ? createRainState(width, height) : null;
    let emberState = effect === "embers" ? createEmberState(width, height) : null;
    let snowState = effect === "snow" ? createSnowState(width, height) : null;

    const syncSize = () => {
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(rect.width || window.innerWidth || 1280));
      const nextH = Math.max(1, Math.round(rect.height || window.innerHeight || 720));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      const sizeChanged = nextW !== width || nextH !== height;
      width = nextW;
      height = nextH;

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (sizeChanged) {
        if (effect === "rain") rainState = createRainState(width, height);
        if (effect === "embers") emberState = createEmberState(width, height);
        if (effect === "snow") snowState = createSnowState(width, height);
      }
    };

    syncSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(syncSize);
      resizeObserver.observe(canvas);
    } else {
      window.addEventListener("resize", syncSize);
    }

    let rafId: number | null = null;
    let disposed = false;
    let elapsed = 0;
    let lastTime: number | null = null;

    const renderRain = (dt: number) => {
      if (!ctx || !rainState) return;
      ctx.clearRect(0, 0, width, height);

      // Subtle window condensation mist drift
      for (const orb of rainState.mists) {
        orb.x += orb.vx * dt;
        orb.y += orb.vy * dt;
        if (orb.x < -orb.radius) orb.x = width + orb.radius;
        if (orb.x > width + orb.radius) orb.x = -orb.radius;
        if (orb.y > height + orb.radius) orb.y = -orb.radius;

        const grad = ctx.createRadialGradient(
          orb.x,
          orb.y,
          0,
          orb.x,
          orb.y,
          orb.radius
        );
        const rgb =
          orb.hue === "violet"
            ? "167, 139, 250"
            : orb.hue === "amber"
              ? "251, 191, 36"
              : "147, 197, 253";
        grad.addColorStop(0, `rgba(${rgb}, ${orb.opacity})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Slanted glowing raindrops
      const slantX = -0.22;
      ctx.lineCap = "round";
      for (const drop of rainState.drops) {
        drop.y += drop.speed * dt;
        drop.x += drop.speed * slantX * dt;

        if (drop.y - drop.length > height) {
          drop.y = -drop.length - Math.random() * 60;
          drop.x = Math.random() * (width + 200) - 40;
        }
        if (drop.x < -100) {
          drop.x = width + 80;
        }

        const dx = drop.length * slantX;
        const dy = drop.length;
        ctx.lineWidth = 0.7 + drop.depth * 1.1;
        ctx.strokeStyle = drop.warm
          ? `rgba(253, 212, 160, ${drop.opacity * 0.85})`
          : `rgba(216, 232, 255, ${drop.opacity})`;
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x + dx, drop.y + dy);
        ctx.stroke();
      }
    };

    const renderEmbers = (dt: number) => {
      if (!ctx || !emberState) return;
      ctx.clearRect(0, 0, width, height);

      // Organic hearth glow pulse along bottom center
      const flicker =
        0.5 +
        0.24 * Math.sin(elapsed * 3.1) +
        0.16 * Math.sin(elapsed * 7.3 + 1.4) +
        0.1 * Math.cos(elapsed * 11.7);
      const glowRadius = Math.max(width, height) * (0.48 + flicker * 0.06);
      const glowGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 1.04,
        10,
        width * 0.5,
        height * 0.96,
        glowRadius
      );
      glowGrad.addColorStop(0, `rgba(255, 138, 43, ${0.24 + flicker * 0.12})`);
      glowGrad.addColorStop(0.45, `rgba(234, 88, 12, ${0.11 + flicker * 0.06})`);
      glowGrad.addColorStop(1, "rgba(180, 40, 12, 0)");
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, width, height);

      // Rising warm sparks
      for (let i = 0; i < emberState.length; i++) {
        const p = emberState[i];
        p.life += dt;
        p.y -= p.vy * dt;
        p.x +=
          (p.vx + Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp) * dt;

        if (p.life >= p.maxLife || p.y < -20) {
          emberState[i] = spawnEmber(width, height, false);
          continue;
        }

        const progress = p.life / p.maxLife;
        const fadeIn = Math.min(1, progress * 6);
        const fadeOut = Math.max(0, 1 - Math.pow(progress, 1.7));
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * 8.5 + p.phase);
        const alpha = fadeIn * fadeOut * pulse;

        const r = p.radius * (1 - progress * 0.35);
        const haloRadius = r * 4.2;

        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloRadius);
        if (p.temperature > 0.55) {
          halo.addColorStop(0, `rgba(255, 245, 200, ${alpha})`);
          halo.addColorStop(0.35, `rgba(251, 191, 36, ${alpha * 0.7})`);
          halo.addColorStop(1, "rgba(234, 88, 12, 0)");
        } else {
          halo.addColorStop(0, `rgba(255, 214, 140, ${alpha})`);
          halo.addColorStop(0.4, `rgba(249, 115, 22, ${alpha * 0.65})`);
          halo.addColorStop(1, "rgba(185, 28, 28, 0)");
        }

        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, haloRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const renderSnow = (dt: number) => {
      if (!ctx || !snowState) return;
      ctx.clearRect(0, 0, width, height);

      const windGust = Math.sin(elapsed * 0.35) * 16 + Math.cos(elapsed * 0.17) * 8;

      for (const flake of snowState) {
        flake.y += flake.vy * dt;
        flake.x +=
          (windGust * (0.35 + flake.depth * 0.65) +
            Math.sin(elapsed * flake.swayFreq + flake.phase) * flake.swayAmp) *
          dt;

        if (flake.y - flake.radius * 2 > height) {
          flake.y = -flake.radius * 2 - Math.random() * 20;
          flake.x = Math.random() * width;
        }
        if (flake.x > width + 24) flake.x = -24;
        if (flake.x < -24) flake.x = width + 24;

        const outerR = flake.radius * 2.1;
        const grad = ctx.createRadialGradient(
          flake.x,
          flake.y,
          0,
          flake.x,
          flake.y,
          outerR
        );
        grad.addColorStop(0, `rgba(255, 255, 255, ${flake.opacity})`);
        grad.addColorStop(0.55, `rgba(224, 242, 254, ${flake.opacity * 0.62})`);
        grad.addColorStop(1, "rgba(224, 242, 254, 0)");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, outerR, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      rafId = null;
      if (disposed || isPausedRef.current) {
        lastTime = null;
        return;
      }
      const dt =
        lastTime !== null
          ? Math.min(Math.max((now - lastTime) / 1000, 0), 0.05)
          : 0.016;
      lastTime = now;
      elapsed += dt;

      if (effect === "rain") {
        renderRain(dt);
      } else if (effect === "embers") {
        renderEmbers(dt);
      } else {
        renderSnow(dt);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (disposed || isPausedRef.current || rafId !== null) return;
      lastTime = null;
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTime = null;
    };

    const handleVisibilityToggle = () => {
      if (document.visibilityState === "hidden") {
        stopLoop();
      } else if (!isPausedRef.current) {
        startLoop();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityToggle);

    if (!isPausedRef.current) {
      startLoop();
    }

    return () => {
      disposed = true;
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityToggle);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener("resize", syncSize);
      }
      try {
        ctx?.clearRect(0, 0, width, height);
      } catch {
        // Ignore teardown errors
      }
    };
  }, [effect, isAnimationDisabled]);

  return (
    <div
      id={id}
      data-scene-effect={effect}
      data-animation-paused={String(isEffectivelyPaused)}
      aria-hidden="true"
      className={`pointer-events-none relative h-full w-full overflow-hidden ${className}`}
    >
      {!isAnimationDisabled && (
        <canvas ref={canvasRef} className="block h-full w-full" />
      )}
    </div>
  );
}
