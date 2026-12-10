/**
 * O'zbek kirill → o'zbek lotin (1995-yilgi alifbo qoidalari).
 *
 * Tender portallari buyurtmachi, hudud va lot nomini ko'pincha o'zbek kirillida beradi
 * ("Тошкент вилояти"), panel esa lotinda. Panel tili `uz` bo'lsa bunday matn lotinda
 * ko'rsatiladi. Rus tilidagi matn ("Самаркандская область", "город Ташкент") o'zgarmaydi —
 * uni lotinga o'girish o'qib bo'lmaydigan so'z beradi. Asl matn bazada o'zgarmaydi (qidiruv
 * ham asl matn bo'yicha), faqat ko'rinish.
 */

const CYRILLIC = /[Ѐ-ӿ]/;
/** Faqat o'zbek kirilliga xos harflar. */
const UZ_LETTERS = /[ЎўҚқҒғҲҳ]/;
/** O'zbek tilida yo'q harflar yoki rus so'zlari — matn ruscha. */
const RU_LETTERS = /[ЫыЩщ]/;
const RU_WORDS =
  /(^|[^\p{L}])(область|области|город|района?|республика|республики|компания|управление|министерство|общество|ООО|АО|для|и|по|на)(?=$|[^\p{L}])/iu;
const RU_ENDINGS =
  /\p{L}(ская|ский|ское|ских|ского|ской|ного|ная|ное|ный|ого|ее|ие)(?=$|[^\p{L}])/iu;

/** Matn o'zbek kirillidami (rus emas)? Lotin yoki boshqa yozuvdagi matn — yo'q. */
export function isUzCyrillic(text: string): boolean {
  if (!CYRILLIC.test(text)) return false;
  if (UZ_LETTERS.test(text)) return true;
  if (RU_LETTERS.test(text)) return false;
  return !RU_WORDS.test(text) && !RU_ENDINGS.test(text);
}

const VOWELS = new Set("аеёиоуўэюяАЕЁИОУЎЭЮЯ");
const SIGNS = new Set("ъьЪЬ");

const MAP: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  ж: "j",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "x",
  ч: "ch",
  ш: "sh",
  щ: "sh",
  ъ: "'",
  ы: "i",
  ь: "",
  э: "e",
  ё: "yo",
  ю: "yu",
  я: "ya",
  ў: "o'",
  қ: "q",
  ғ: "g'",
  ҳ: "h",
};

function isLetter(ch: string | undefined): boolean {
  return ch !== undefined && /\p{L}/u.test(ch);
}

function isUpper(ch: string | undefined): boolean {
  return ch !== undefined && ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}

/** Bitta harf: е/ц so'zdagi o'rniga qarab, qolganlari jadvaldan. */
function letter(prev: string | undefined, ch: string): string {
  const lower = ch.toLowerCase();
  if (lower === "е") {
    // So'z boshida va unli yoki ъ/ь dan keyin — "ye" (ер → yer, оила → oila, съезд → syezd)
    return !isLetter(prev) || VOWELS.has(prev!) || SIGNS.has(prev!) ? "ye" : "e";
  }
  if (lower === "ц") {
    // Unlidan keyin "ts" (милиция → militsiya), aks holda "s" (цемент → sement)
    return prev !== undefined && VOWELS.has(prev) ? "ts" : "s";
  }
  return MAP[lower] ?? ch;
}

/** O'zbek kirill matnni lotinga o'giradi (boshqa belgilar o'zgarmaydi). */
export function uzCyrToLat(text: string): string {
  const chars = Array.from(text);
  let out = "";
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]!;
    if (!CYRILLIC.test(ch)) {
      out += ch;
      continue;
    }
    let lat = letter(chars[i - 1], ch);
    if (isUpper(ch) && lat) {
      // Butun so'z katta harfda bo'lsa "SH", aks holda "Sh"
      const wordUpper = isUpper(chars[i + 1]) || (!isLetter(chars[i + 1]) && isUpper(chars[i - 1]));
      lat = wordUpper ? lat.toUpperCase() : lat.charAt(0).toUpperCase() + lat.slice(1);
    }
    out += lat;
  }
  return out;
}

/**
 * Ko'rsatish uchun: panel tili o'zbekcha va matn o'zbek kirillida bo'lsa — lotinda,
 * aks holda o'zgarishsiz. `null`/bo'sh qiymat o'zgarmaydi.
 */
export function uzDisplay<T extends string | null | undefined>(text: T, lang: string): T {
  if (lang !== "uz" || !text || !isUzCyrillic(text)) return text;
  return uzCyrToLat(text) as T;
}
