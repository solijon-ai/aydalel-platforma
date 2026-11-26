import type { Locale } from "../locales";

/**
 * Xatolik sahifalari matni (404, render xatosi) — lug'atning `errors` bo'limi. Alohida faylda:
 * `error.tsx`, `global-error.tsx` va 404 ko'rinishi brauzerda ishlaydi va butun lug'atni (5 til)
 * emas, faqat shu kichik bo'limni yuklaydi. Har bir til lug'ati shu yerdan o'z bo'limini oladi.
 */
export interface ErrorLabels {
  notFoundTitle: string;
  notFoundText: string;
  errorTitle: string;
  errorText: string;
  retry: string;
  home: string;
}

export const ERROR_LABELS: Record<Locale, ErrorLabels> = {
  uz: {
    notFoundTitle: "Sahifa topilmadi",
    notFoundText: "Sahifa ko'chirilgan yoki manzil noto'g'ri yozilgan bo'lishi mumkin.",
    errorTitle: "Xatolik yuz berdi",
    errorText: "Qayta urinib ko'ring. Xato takrorlansa, birozdan keyin qaytib keling.",
    retry: "Qayta urinish",
    home: "Bosh sahifa",
  },
  ru: {
    notFoundTitle: "Страница не найдена",
    notFoundText: "Возможно, страница перемещена или адрес введён с ошибкой.",
    errorTitle: "Что-то пошло не так",
    errorText: "Попробуйте ещё раз. Если ошибка повторится, зайдите немного позже.",
    retry: "Повторить",
    home: "Главная",
  },
  en: {
    notFoundTitle: "Page not found",
    notFoundText: "The page may have been moved, or the address was mistyped.",
    errorTitle: "Something went wrong",
    errorText: "Please try again. If it happens again, come back a little later.",
    retry: "Try again",
    home: "Home",
  },
  tr: {
    notFoundTitle: "Sayfa bulunamadı",
    notFoundText: "Sayfa taşınmış ya da adres yanlış yazılmış olabilir.",
    errorTitle: "Bir şeyler ters gitti",
    errorText: "Lütfen tekrar deneyin. Sorun sürerse biraz sonra yeniden gelin.",
    retry: "Tekrar dene",
    home: "Ana sayfa",
  },
  zh: {
    notFoundTitle: "页面未找到",
    notFoundText: "页面可能已被移动，或地址输入有误。",
    errorTitle: "出错了",
    errorText: "请重试。如果问题仍然存在，请稍后再来。",
    retry: "重试",
    home: "首页",
  },
};
