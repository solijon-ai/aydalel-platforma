"use client";

import { useEffect } from "react";

/**
 * `data-reveal` belgili elementlar ekranga kirganda pastdan yumshoq "suzib" chiqadi
 * (`--d` — navbat raqami, kechikish uchun). JS bo'lmasa yoki ishlamasa — hammasi darhol
 * ko'rinadi: yashirish faqat `html.motion-ready` bo'lganda qo'llanadi.
 */
export function ScrollReveal() {
  useEffect(() => {
    const root = document.documentElement;
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-shown", "");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    const watch = () => {
      document
        .querySelectorAll("[data-reveal]:not([data-shown])")
        .forEach((el) => observer.observe(el));
    };
    watch();
    root.classList.add("motion-ready");
    // Keyin qo'shilgan elementlar (sahifa ichidagi o'tishlar) ham kuzatiladi
    const mutations = new MutationObserver(watch);
    mutations.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
      root.classList.remove("motion-ready");
    };
  }, []);
  return null;
}
