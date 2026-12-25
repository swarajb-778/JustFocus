"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildCssMeshFromShaderColors,
  hexToRgbNormalized,
} from "./themeUtils";

export interface WebGLGradientCanvasProps {
  /** 4 hex color stops driving the organic simplex noise mesh gradient. */
  colors: readonly [string, string, string, string];
  /** Optional CSS gradient rendered underneath & used for static/fallback mode. */
  fallbackGradient?: string;
  /** Disables live animation (e.g. `settings.extras.noAnimatedThemes`). */
  paused?: boolean;
  /** Time speed multiplier (default `1`). */
  speed?: number;
  /** Optional element ID (e.g. `bg-canvas`). */
  id?: string;
  className?: string;
}

type RendererBackend = "webgl2" | "webgl1" | "css-fallback";

const VERTEX_SHADER_WEBGL2 = `#version 300 es
precision highp float;
in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const VERTEX_SHADER_WEBGL1 = `
precision highp float;
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_BODY_GLSL = `
uniform float u_time;
uniform vec2 u_resolution;
uniform vec3 u_color0;
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;

vec4 permute(vec4 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod(i, 289.0);
  vec4 p = permute(
    permute(
      permute(i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0)
    )
    + i.x + vec4(0.0, i1.x, i2.x, 1.0)
  );

  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(
    vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3))
  );
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(
    0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)),
    0.0
  );
  m = m * m;
  return 42.0 * dot(
    m * m,
    vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3))
  );
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 computeMeshGradient(vec2 uv) {
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(clamp(aspect, 0.7, 1.9), 1.0) * 1.45;
  float t = u_time * 0.14;

  // Two-stage domain-warped 3D simplex noise for silky flowing waves
  float qx = snoise(vec3(p * 0.85, t));
  float qy = snoise(vec3(p * 0.85 + vec2(5.2, 1.3), t * 0.92 + 11.4));

  vec2 q = vec2(qx, qy);
  float rx = snoise(vec3(p * 1.12 + 0.62 * q + vec2(1.7, 9.2), t * 0.82 + 4.2));
  float ry = snoise(vec3(p * 1.12 + 0.62 * q + vec2(8.3, 2.8), t * 0.76 + 7.9));

  float f1 = smoothstep(-0.62, 0.74, snoise(vec3(p + 0.72 * vec2(rx, ry), t * 0.68)));
  float f2 = smoothstep(-0.68, 0.68, rx * 0.64 + qx * 0.36);
  float f3 = smoothstep(-0.58, 0.82, ry * 0.52 + (uv.y - 0.5) * 0.82 + qy * 0.28);

  vec3 bandA = mix(u_color0, u_color1, f1);
  vec3 bandB = mix(u_color2, u_color3, f2);
  vec3 color = mix(bandA, bandB, f3);

  // Luminous crest highlight & subtle organic depth
  float highlight = smoothstep(0.32, 0.92, f1 * f2) * 0.14;
  color = mix(color, u_color3, highlight);

  // Subtle dither to eliminate 8-bit gradient banding
  float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  return clamp(color + dither, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_WEBGL2 = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
${FRAGMENT_BODY_GLSL}
void main() {
  outColor = vec4(computeMeshGradient(v_uv), 1.0);
}
`;

const FRAGMENT_SHADER_WEBGL1 = `
precision highp float;
varying vec2 v_uv;
${FRAGMENT_BODY_GLSL}
void main() {
  gl_FragColor = vec4(computeMeshGradient(v_uv), 1.0);
}
`;

function compileShader(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function linkProgram(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string
): {
  program: WebGLProgram;
  vertexShader: WebGLShader;
  fragmentShader: WebGLShader;
} | null {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  if (!vertexShader) return null;
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (!fragmentShader) {
    gl.deleteShader(vertexShader);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    return null;
  }

  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    return null;
  }

  return { program, vertexShader, fragmentShader };
}

function queryReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function WebGLGradientCanvas({
  colors,
  fallbackGradient,
  paused = false,
  speed = 1,
  id,
  className = "",
}: WebGLGradientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] =
    useState<boolean>(queryReducedMotion);
  const [isDocumentHidden, setIsDocumentHidden] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.visibilityState === "hidden"
      : false
  );
  const [contextGeneration, setContextGeneration] = useState(0);
  const [backend, setBackend] = useState<RendererBackend>("css-fallback");

  // Keep latest palette & speed in refs so palette changes don't rebuild the GL program
  const normalizedColors = useMemo<
    [
      [number, number, number],
      [number, number, number],
      [number, number, number],
      [number, number, number],
    ]
  >(
    () => [
      hexToRgbNormalized(colors[0]),
      hexToRgbNormalized(colors[1]),
      hexToRgbNormalized(colors[2]),
      hexToRgbNormalized(colors[3]),
    ],
    [colors]
  );

  const colorsRef = useRef(normalizedColors);
  colorsRef.current = normalizedColors;

  const speedRef = useRef(speed);
  speedRef.current = speed;

  const isAnimationDisabled = paused || prefersReducedMotion;
  const isEffectivelyPaused = isAnimationDisabled || isDocumentHidden;

  const isPausedRef = useRef(isEffectivelyPaused);
  isPausedRef.current = isEffectivelyPaused;

  const cssBackdrop = useMemo(
    () => fallbackGradient ?? buildCssMeshFromShaderColors(colors),
    [fallbackGradient, colors]
  );

  // Track prefers-reduced-motion reactively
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

  // Track document visibility to pause RAF cleanly when tab is hidden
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

  // Initialize WebGL2 (with WebGL1 fallback) and manage RAF lifecycle
  useEffect(() => {
    if (isAnimationDisabled) {
      setBackend("css-fallback");
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const contextAttrs: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    };

    let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
    let isWebGL2 = false;

    try {
      const gl2 = canvas.getContext(
        "webgl2",
        contextAttrs
      ) as WebGL2RenderingContext | null;
      if (gl2) {
        gl = gl2;
        isWebGL2 = true;
      } else {
        const gl1 = (canvas.getContext("webgl", contextAttrs) ??
          canvas.getContext(
            "experimental-webgl",
            contextAttrs
          )) as WebGLRenderingContext | null;
        if (gl1) {
          gl = gl1;
          isWebGL2 = false;
        }
      }
    } catch {
      gl = null;
    }

    if (!gl) {
      setBackend("css-fallback");
      return;
    }

    const compiled = linkProgram(
      gl,
      isWebGL2 ? VERTEX_SHADER_WEBGL2 : VERTEX_SHADER_WEBGL1,
      isWebGL2 ? FRAGMENT_SHADER_WEBGL2 : FRAGMENT_SHADER_WEBGL1
    );

    if (!compiled) {
      setBackend("css-fallback");
      return;
    }

    const { program, vertexShader, fragmentShader } = compiled;
    setBackend(isWebGL2 ? "webgl2" : "webgl1");

    // Full-screen cover triangle (zero diagonal seam, minimal vertices)
    const positionBuffer = gl.createBuffer();
    const vertices = new Float32Array([-1, -1, 3, -1, -1, 3]);
    let vao: WebGLVertexArrayObject | null = null;

    const posLoc = gl.getAttribLocation(program, "a_position");
    const uTimeLoc = gl.getUniformLocation(program, "u_time");
    const uResolutionLoc = gl.getUniformLocation(program, "u_resolution");
    const uColorLocs = [
      gl.getUniformLocation(program, "u_color0"),
      gl.getUniformLocation(program, "u_color1"),
      gl.getUniformLocation(program, "u_color2"),
      gl.getUniformLocation(program, "u_color3"),
    ] as const;

    if (isWebGL2 && "createVertexArray" in gl) {
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    if (posLoc >= 0) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    }

    let width = 1;
    let height = 1;

    const syncCanvasSize = () => {
      if (!canvas || !gl) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // Soft mesh gradient looks identical at capped internal buffer resolution and saves GPU power
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(targetW, targetH, 1));
      width = Math.max(1, Math.round(targetW * scale));
      height = Math.max(1, Math.round(targetH * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
    };

    syncCanvasSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(syncCanvasSize);
      resizeObserver.observe(canvas);
    } else {
      window.addEventListener("resize", syncCanvasSize);
    }

    let rafId: number | null = null;
    let disposed = false;
    let contextLost = false;
    let elapsedSec = 0;
    let lastTimestamp: number | null = null;

    const drawFrame = () => {
      if (!gl || disposed || contextLost) return;
      gl.useProgram(program);
      if (vao && isWebGL2 && "bindVertexArray" in gl) {
        gl.bindVertexArray(vao);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
        if (posLoc >= 0) {
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
        }
      }

      if (uTimeLoc) gl.uniform1f(uTimeLoc, elapsedSec);
      if (uResolutionLoc) gl.uniform2f(uResolutionLoc, width, height);

      const palette = colorsRef.current;
      for (let i = 0; i < 4; i++) {
        const loc = uColorLocs[i];
        if (loc) {
          const [r, g, b] = palette[i];
          gl.uniform3f(loc, r, g, b);
        }
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const tick = (now: number) => {
      rafId = null;
      if (disposed || contextLost || isPausedRef.current) {
        lastTimestamp = null;
        return;
      }
      if (lastTimestamp !== null) {
        const dt = Math.min(Math.max((now - lastTimestamp) / 1000, 0), 0.1);
        elapsedSec += dt * speedRef.current;
      }
      lastTimestamp = now;
      drawFrame();
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (disposed || contextLost || isPausedRef.current || rafId !== null) {
        return;
      }
      lastTimestamp = null;
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTimestamp = null;
    };

    const handleVisibilityToggle = () => {
      if (document.visibilityState === "hidden") {
        stopLoop();
      } else if (!isPausedRef.current) {
        startLoop();
      }
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      stopLoop();
      setBackend("css-fallback");
    };

    // Phones drop GPU contexts of background tabs; set everything up again after
    const handleContextRestored = () => {
      setContextGeneration((generation) => generation + 1);
    };

    document.addEventListener("visibilitychange", handleVisibilityToggle);
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);

    // Paint initial frame and start RAF when visible
    drawFrame();
    if (!isPausedRef.current) {
      startLoop();
    }

    return () => {
      disposed = true;
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityToggle);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener("resize", syncCanvasSize);
      }

      // Release all WebGL GPU allocations cleanly (zero leaks)
      try {
        gl.useProgram(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        if (vao && isWebGL2 && "deleteVertexArray" in gl) {
          gl.bindVertexArray(null);
          gl.deleteVertexArray(vao);
        }
        if (positionBuffer) gl.deleteBuffer(positionBuffer);
        gl.detachShader(program, vertexShader);
        gl.detachShader(program, fragmentShader);
        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);
        gl.deleteProgram(program);
      } catch {
        // Context may already be lost during teardown
      }
    };
  }, [isAnimationDisabled, contextGeneration]);

  return (
    <div
      id={id}
      data-renderer={backend}
      data-animation-paused={String(isEffectivelyPaused)}
      aria-hidden="true"
      className={`pointer-events-none relative h-full w-full overflow-hidden ${className}`}
      style={{ background: cssBackdrop }}
    >
      {!isAnimationDisabled && (
        <canvas
          ref={canvasRef}
          className={`block h-full w-full transition-opacity duration-500 ${
            backend === "css-fallback" ? "opacity-0" : "opacity-100"
          }`}
        />
      )}
    </div>
  );
}
