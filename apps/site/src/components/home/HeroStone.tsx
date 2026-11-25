"use client";

import { useEffect, useRef, useState } from "react";

import {
  graniteCanvas,
  graniteDataUrl,
  isLowPower,
  prefersReducedMotion,
  whenIdle,
} from "@/lib/graniteTexture";
import { paletteFrom } from "@/lib/stone";

/**
 * Hero foni (haqiqiy video bo'lmaganda): protsedurali sayqallangan granit + sekin siljiydigan
 * yorug'lik (WebGL fragment sheyderi). Ostida — serverdagi CSS gradient (`hero-stone-fallback`),
 * shuning uchun LCP (sarlavha) JS/WebGL'ni kutmaydi. WebGL bo'lmasa — CSS tekstura + yaltiroq chiziq.
 * `prefers-reduced-motion` — bitta statik kadr. Ekrandan chiqsa yoki tab yashirilsa — to'xtaydi.
 */

const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;
uniform float uTexPx;
uniform float uTexel;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec2 px = vUv * uRes;
  vec2 uv = px / uTexPx + vec2(uTime * 0.0045, uTime * 0.002);
  vec3 c = texture2D(uTex, uv).rgb;
  float l = luma(c);
  float lx = luma(texture2D(uTex, uv + vec2(uTexel, 0.0)).rgb);
  float ly = luma(texture2D(uTex, uv + vec2(0.0, uTexel)).rgb);
  // Kristallar chegarasidagi mayda notekislik — sayqallangan yuzada yaltirash beradi
  vec3 n = normalize(vec3((l - lx) * 0.9, (l - ly) * 0.9, 1.0));

  vec2 p = vUv * 2.0 - 1.0;
  p.x *= uRes.x / uRes.y;
  // Yaltiroq chiziq (studiya chirog'ining aksi) sekin chapdan o'ngga suriladi
  float sweep = mod(uTime * 0.035, 3.6) - 1.4;
  float d = dot(p, normalize(vec2(1.0, 0.42))) - sweep * (uRes.x / uRes.y);
  float band = exp(-d * d * 2.6);
  vec3 L = normalize(vec3(0.35, 0.55, 1.0));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float nh = max(dot(n, H), 0.0);
  float glint = smoothstep(0.55, 0.9, l) * pow(nh, 60.0) * band;

  // Ko'k-kulrang tus, chuqur qora slyuda; chiziq ostida yorqinroq va iliqroq
  vec3 col = c * vec3(0.92, 0.98, 1.07) * (0.8 + 0.4 * band);
  col += vec3(1.0, 0.94, 0.86) * (band * 0.06 + glint * 0.7);
  // Chap tomonda matn uchun qorong'iroq, chetlarda vinyetka
  float vignette = smoothstep(1.9, 0.35, length(p * vec2(0.62, 1.0)));
  col *= mix(0.45, 1.0, vignette);
  gl_FragColor = vec4(col, 1.0);
}`;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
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

interface Running {
  stop: () => void;
}

function startGl(
  canvas: HTMLCanvasElement,
  texture: HTMLCanvasElement,
  options: { reduced: boolean; lowPower: boolean; onReady: () => void },
): Running | null {
  const gl = canvas.getContext("webgl", {
    antialias: false,
    alpha: false,
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

  const uRes = gl.getUniformLocation(program, "uRes");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uTexPx = gl.getUniformLocation(program, "uTexPx");
  gl.uniform1f(gl.getUniformLocation(program, "uTexel"), 1 / texture.width);

  const dprCap = options.lowPower ? 1 : 1.5;
  let width = 0;
  let height = 0;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uRes, width, height);
    // Tekstura ekranda ~ 1100 CSS px (makro ko'rinish)
    // Bir tekstura piksel ≈ bir CSS piksel: kichik (512) tekstura cho'zilib loyqa bo'lmaydi.
    gl.uniform1f(uTexPx, texture.width * 1.05 * dpr);
  };
  resize();

  let frame = 0;
  let visible = true;
  let last = 0;
  const started = performance.now();
  const draw = (time: number) => {
    gl.uniform1f(uTime, 57 + (time - started) / 1000);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  const minDelta = options.lowPower ? 1000 / 24 : 1000 / 40;
  const loop = (time: number) => {
    frame = 0;
    if (!visible || document.hidden) return;
    if (time - last >= minDelta) {
      last = time;
      draw(time);
    }
    frame = requestAnimationFrame(loop);
  };
  const play = () => {
    if (options.reduced || frame) return;
    frame = requestAnimationFrame(loop);
  };

  draw(started);
  options.onReady();
  play();

  const observer = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    if (visible) play();
  });
  observer.observe(canvas);
  const onVisibility = () => {
    if (!document.hidden) play();
  };
  document.addEventListener("visibilitychange", onVisibility);
  const onResize = () => {
    resize();
    if (options.reduced) draw(started);
  };
  window.addEventListener("resize", onResize);

  return {
    stop: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

export function HeroStone({ color, speckle }: { color: string; speckle: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<"pending" | "gl" | "css">("pending");
  const [cssTexture, setCssTexture] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let running: Running | null = null;
    let cancelled = false;
    const reduced = prefersReducedMotion();
    const lowPower = isLowPower();
    const spec = {
      seed: 20260101,
      size: lowPower ? 512 : 1024,
      grain: lowPower ? 3.2 : 4.2,
      palette: paletteFrom(color, speckle),
    };
    const cancelIdle = whenIdle(() => {
      if (cancelled) return;
      const texture = graniteCanvas(spec);
      if (texture) {
        running = startGl(canvas, texture, { reduced, lowPower, onReady: () => setMode("gl") });
      }
      if (!running) {
        setCssTexture(graniteDataUrl({ ...spec, size: 512, grain: 2.8 }));
        setMode("css");
      }
    }, 800);
    return () => {
      cancelled = true;
      cancelIdle();
      running?.stop();
    };
  }, [color, speckle]);

  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 size-full transition-opacity duration-[1600ms] ${mode === "gl" ? "opacity-100" : "opacity-0"}`}
      />
      {mode === "css" && cssTexture ? (
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="absolute -inset-[8%] animate-drift opacity-90"
            style={{ backgroundImage: `url(${cssTexture})`, backgroundSize: "420px 420px" }}
          />
          <div className="absolute inset-y-0 -inset-x-1/2 animate-sheen bg-[linear-gradient(105deg,transparent_35%,rgb(255_244_228/0.22)_48%,transparent_60%)] mix-blend-screen" />
        </div>
      ) : null}
    </div>
  );
}
