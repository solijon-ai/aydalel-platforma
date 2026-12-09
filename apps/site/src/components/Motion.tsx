"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { LOADER_EVENT, loaderActive } from "@/lib/loader";

/**
 * Saytning harakat qatlami (yumshoq, "qo'pol" emas):
 *  - Lenis — silliq, inersiyali scroll (g'ildirakda; telefonda — tabiiy barmoq scroll'i);
 *  - `[data-lines]` — sarlavha qatorlari niqob ostidan ko'tarilib chiqadi;
 *  - `[data-hero-title]` / `[data-hero-item]` — sahifa ochilganda hero harfma-harf paydo bo'ladi;
 *  - `[data-band-row]` — kinetik lenta: qatorlar scroll bilan qarama-qarshi suriladi;
 *  - `[data-parallax="N"]` — rasm o'z ramkasi ichida ±N% suzadi;
 *  - `[data-wordmark]` — footer'dagi katta nom harfma-harf ko'tariladi.
 * Hammasi faqat JS ishlaganda qo'llanadi (JS'siz sahifa to'liq o'qiladi), `prefers-reduced-motion`
 * da umuman o'chadi. Sahifa almashganda effektlar qaytariladi va qayta quriladi.
 */

gsap.registerPlugin(ScrollTrigger, SplitText);

const EASE = "expo.out";

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Motion() {
  const pathname = usePathname();

  // Silliq scroll — bir marta (sahifalar almashganda ham saqlanadi)
  useEffect(() => {
    if (reducedMotion()) return;
    const lenis = new Lenis({
      lerp: 0.09,
      wheelMultiplier: 0.95,
      smoothWheel: true,
      // Ichki havolalar (#calculator) ham silliq; sarlavha balandligi hisobga olinadi
      anchors: { offset: -72 },
    });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.lagSmoothing(0);
    document.documentElement.classList.add("smooth-scroll");

    // Lenis kadr tsikli faqat kerak bo'lganda: g'ildirak/teginish/tugma/bosishda uyg'onadi va scroll
    // to'xtagach (~0,5 s) uxlaydi. Doimiy tsikl (gsap.ticker'ga ulash) sahifa jim turganda ham
    // har kadrda asosiy oqimni band qilardi — telefonda bu qotish va past tezlik bali (TBT/INP).
    let rafId = 0;
    let idle = 0;
    const loop = (time: number) => {
      lenis.raf(time);
      idle = lenis.isScrolling ? 0 : idle + 1;
      rafId = idle > 30 ? 0 : requestAnimationFrame(loop);
    };
    const wake = () => {
      idle = 0;
      if (rafId) return;
      // Uxlagan vaqt bitta "katta qadam" bo'lib qolmasin (aks holda silliq scroll sakraydi)
      lenis.time = performance.now();
      rafId = requestAnimationFrame(loop);
    };
    const WAKE_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown", "click"] as const;
    // capture: Lenis'ning o'z tinglovchisidan oldin (vaqt hisobi to'g'ri boshlansin)
    for (const name of WAKE_EVENTS) {
      window.addEventListener(name, wake, { capture: true, passive: true });
    }

    // Modal oyna (dialog) ochiq bo'lsa sahifa scroll'i to'xtaydi
    const sync = () => {
      if (document.querySelector("dialog[open]")) lenis.stop();
      else lenis.start();
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });

    return () => {
      observer.disconnect();
      for (const name of WAKE_EVENTS) {
        window.removeEventListener(name, wake, { capture: true });
      }
      cancelAnimationFrame(rafId);
      lenis.destroy();
      document.documentElement.classList.remove("smooth-scroll");
    };
  }, []);

  // Sahifa effektlari
  useEffect(() => {
    if (reducedMotion()) return;

    // Matn bo'laklarga (qator/harf) BIR MARTA bo'linadi va animatsiya tugashi bilan oddiy matnga
    // qaytadi. `autoSplit` ishlatilmaydi: u har yangi shrift fayli yuklanganda (sahifada birinchi
    // uchragan belgi yoki qalinlik) sahifadagi BARCHA sarlavhalarni qayta bo'ladi — telefonda bu
    // scroll o'rtasida ~1 s qotish edi. Qaytarilgan matn ekran eni o'zgarsa o'zi qayta tiziladi.
    const splits: SplitText[] = [];
    const reveal = (
      el: HTMLElement,
      type: "lines" | "lines,chars",
      vars: gsap.TweenVars,
      timeline?: gsap.core.Timeline,
      position?: gsap.Position,
    ) => {
      const split = SplitText.create(el, { type, mask: "lines" });
      splits.push(split);
      const tween = {
        ...vars,
        onComplete: () => split.revert(),
      };
      const targets = type === "lines" ? split.lines : split.chars;
      if (timeline) timeline.from(targets, tween, position);
      else gsap.from(targets, tween);
    };

    const ctx = gsap.context(() => {
      // Hero: sarlavha harflari niqob ostidan, so'ng qolgan matn va tugmalar
      const heroTitle = document.querySelector<HTMLElement>("[data-hero-title]");
      const heroItems = gsap.utils.toArray<HTMLElement>("[data-hero-item]");
      // Yuklanish pardasi ochiq bo'lsa — hero animatsiyasi parda eriganda boshlanadi
      const waiting = loaderActive();
      const intro = gsap.timeline({ delay: waiting ? 0.05 : 0.15, paused: waiting });
      if (waiting) {
        window.addEventListener(LOADER_EVENT, () => intro.play(), { once: true });
      }
      if (heroTitle) {
        reveal(
          heroTitle,
          "lines,chars",
          { yPercent: 115, duration: 1.25, ease: EASE, stagger: 0.028 },
          intro,
          0,
        );
      }
      if (heroItems.length) {
        intro.from(
          heroItems,
          { y: 22, opacity: 0, duration: 1.1, ease: "power3.out", stagger: 0.09 },
          heroTitle ? "-=0.85" : 0,
        );
      }

      // Kinetik lenta: qatorlar qarama-qarshi tomonga, scroll bilan
      gsap.utils.toArray<HTMLElement>("[data-band-row]").forEach((row) => {
        const dir = row.dataset.bandRow === "right" ? 1 : -1;
        gsap.fromTo(
          row,
          { xPercent: dir > 0 ? -18 : 0 },
          {
            xPercent: dir > 0 ? 0 : -18,
            ease: "none",
            scrollTrigger: {
              trigger: row.closest("[data-band]") ?? row,
              start: "top bottom",
              end: "bottom top",
              scrub: 0.8,
            },
          },
        );
      });

      // Parallaks: rasm o'z ramkasi ichida sekin suzadi
      gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((el) => {
        const amount = Number(el.dataset.parallax) || 8;
        gsap.fromTo(
          el,
          { yPercent: -amount },
          {
            yPercent: amount,
            ease: "none",
            scrollTrigger: {
              trigger: el.parentElement ?? el,
              start: "top bottom",
              end: "bottom top",
              scrub: true,
            },
          },
        );
      });
    });

    // Pastdagi sarlavhalar — shriftlar yuklangach (qator chegaralari to'g'ri bo'lsin)
    let alive = true;
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (!alive) return;
      ctx.add(() => {
        // Sarlavhalar: qatorma-qator, ekranga kirganda bir marta
        gsap.utils.toArray<HTMLElement>("[data-lines]").forEach((el) => {
          reveal(el, "lines", {
            yPercent: 110,
            duration: 1.15,
            ease: EASE,
            stagger: 0.09,
            scrollTrigger: { trigger: el, start: "top 88%", once: true },
          });
        });
        // Footer'dagi katta nom
        gsap.utils.toArray<HTMLElement>("[data-wordmark]").forEach((el) => {
          reveal(el, "lines,chars", {
            yPercent: 105,
            duration: 1.3,
            ease: EASE,
            stagger: 0.04,
            scrollTrigger: { trigger: el, start: "top 95%", once: true },
          });
        });
      });
      ScrollTrigger.refresh();
    });

    // Rasmlar yuklanib sahifa balandligi o'zgarsa — triggerlar qayta hisoblanadi. `refresh` butun
    // sahifani qayta o'lchaydi (telefonda qimmat): ketma-ket o'zgarishlar bitta chaqiruvga yig'iladi
    let timer = 0;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => ScrollTrigger.refresh(), 250);
    };
    const resize = new ResizeObserver(refresh);
    resize.observe(document.body);

    return () => {
      alive = false;
      window.clearTimeout(timer);
      resize.disconnect();
      ctx.revert();
      for (const split of splits) split.revert();
    };
  }, [pathname]);

  return null;
}
