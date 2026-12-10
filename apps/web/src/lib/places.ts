/**
 * O'zbekiston shaharlari va viloyatlari — to'g'ri lotin yozuvida (forma takliflari va kiritilgan
 * shaharni bir xil ko'rinishga keltirish uchun). Mavjud yozuvlar o'zgartirilmaydi: faqat saqlashda.
 */

export const UZ_CITIES: readonly string[] = [
  "Toshkent",
  "Andijon",
  "Buxoro",
  "Farg'ona",
  "Jizzax",
  "Namangan",
  "Navoiy",
  "Nukus",
  "Qarshi",
  "Samarqand",
  "Guliston",
  "Termiz",
  "Urganch",
  "Xiva",
  "Angren",
  "Asaka",
  "Bekobod",
  "Beruniy",
  "Boysun",
  "Chirchiq",
  "Chust",
  "Denov",
  "Do'stlik",
  "G'ijduvon",
  "G'uzor",
  "Kattaqo'rg'on",
  "Karmana",
  "Kitob",
  "Kogon",
  "Marg'ilon",
  "Nurota",
  "Olmaliq",
  "Qo'ng'irot",
  "Qo'qon",
  "Quvasoy",
  "Rishton",
  "Shahrisabz",
  "Sherobod",
  "Shirin",
  "Sirdaryo",
  "To'rtko'l",
  "Uchquduq",
  "Urgut",
  "Xo'jayli",
  "Xonobod",
  "Yangiyer",
  "Yangiyo'l",
  "Zarafshon",
  "Zomin",
];

export const UZ_REGIONS: readonly string[] = [
  "Toshkent shahri",
  "Toshkent viloyati",
  "Andijon viloyati",
  "Buxoro viloyati",
  "Farg'ona viloyati",
  "Jizzax viloyati",
  "Namangan viloyati",
  "Navoiy viloyati",
  "Qashqadaryo viloyati",
  "Samarqand viloyati",
  "Sirdaryo viloyati",
  "Surxondaryo viloyati",
  "Xorazm viloyati",
  "Qoraqalpog'iston Respublikasi",
];

/** Forma takliflari: avval shaharlar, keyin viloyatlar. */
export const UZ_PLACES: readonly string[] = [...UZ_CITIES, ...UZ_REGIONS];

/** Eski (rus) yozuvi, kirillcha va inglizcha variantlar → to'g'ri lotin yozuvi. */
const ALIASES: Record<string, string> = {
  tashkent: "Toshkent",
  ташкент: "Toshkent",
  andijan: "Andijon",
  андижан: "Andijon",
  bukhara: "Buxoro",
  buhara: "Buxoro",
  buxara: "Buxoro",
  бухара: "Buxoro",
  fergana: "Farg'ona",
  ferghana: "Farg'ona",
  fargona: "Farg'ona",
  фергана: "Farg'ona",
  jizzakh: "Jizzax",
  jizak: "Jizzax",
  djizak: "Jizzax",
  джизак: "Jizzax",
  джиззак: "Jizzax",
  наманган: "Namangan",
  navoi: "Navoiy",
  navoy: "Navoiy",
  навои: "Navoiy",
  нукус: "Nukus",
  karshi: "Qarshi",
  карши: "Qarshi",
  samarkand: "Samarqand",
  самарканд: "Samarqand",
  gulistan: "Guliston",
  гулистан: "Guliston",
  termez: "Termiz",
  термез: "Termiz",
  urgench: "Urganch",
  ургенч: "Urganch",
  khiva: "Xiva",
  hiva: "Xiva",
  хива: "Xiva",
  chirchik: "Chirchiq",
  чирчик: "Chirchiq",
  almalyk: "Olmaliq",
  алмалык: "Olmaliq",
  kokand: "Qo'qon",
  qoqon: "Qo'qon",
  коканд: "Qo'qon",
  margilan: "Marg'ilon",
  margilon: "Marg'ilon",
  маргилан: "Marg'ilon",
  zarafshan: "Zarafshon",
  зарафшан: "Zarafshon",
  кармана: "Karmana",
  kagan: "Kogon",
  каган: "Kogon",
  shakhrisabz: "Shahrisabz",
  шахрисабз: "Shahrisabz",
  uchkuduk: "Uchquduq",
  учкудук: "Uchquduq",
  kattakurgan: "Kattaqo'rg'on",
  каттакурган: "Kattaqo'rg'on",
  angren: "Angren",
  ангрен: "Angren",
  bekabad: "Bekobod",
  бекабад: "Bekobod",
  yangiyul: "Yangiyo'l",
  янгиюль: "Yangiyo'l",
  gijduvan: "G'ijduvon",
  гиждуван: "G'ijduvon",
};

/** Solishtirish kaliti: kichik harf, apostrof turlari bitta, ortiqcha bo'shliqsiz. */
function placeKey(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[ʻʼ‘’`´]/g, "'")
    .toLowerCase();
}

const CANONICAL = new Map<string, string>([
  ...UZ_PLACES.map((p) => [placeKey(p), p] as const),
  // Apostrofsiz yozilgan variant ham taniladi: "fargona" → "Farg'ona"
  ...UZ_PLACES.map((p) => [placeKey(p).replace(/'/g, ""), p] as const),
  ...Object.entries(ALIASES).map(([k, v]) => [placeKey(k), v] as const),
]);

/**
 * Kiritilgan shahar nomini ro'yxatdagi to'g'ri yozuvga keltiradi ("Navoi", "навои" → "Navoiy").
 * Ro'yxatda yo'q nom o'zgarmaydi (faqat chetidagi bo'shliqlar olib tashlanadi).
 */
export function normalizeCity(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  return CANONICAL.get(placeKey(trimmed)) ?? trimmed;
}
