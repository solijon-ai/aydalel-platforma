/**
 * «Mening hovlim» sahifasi matnlari (5 til). Asosiy lug'atlardan alohida: sahifa mustaqil
 * (saytda va mijozlar botining Mini App'ida bir xil ochiladi).
 */

import type { Locale } from "./locales";

export interface YardDictionary {
  meta: { title: string; description: string };
  eyebrow: string;
  title: string;
  subtitle: string;
  telegram: string;
  steps: { zones: string; sizes: string; send: string };
  zones: { heading: string; hint: string; next: string; none: string };
  sizes: {
    heading: string;
    hint: string;
    m2: string;
    dims: string;
    area: string;
    length: string;
    lengthOnly: string;
    width: string;
    count: string;
    stepWidth: string;
    depth: string;
    stone: string;
    managerPicks: string;
    more: string;
    thickness: string;
    from: string;
    noProducts: string;
    unknownSize: string;
    back: string;
    next: string;
  };
  result: {
    heading: string;
    product: string;
    quantity: string;
    total: string;
    grandTotal: string;
    partial: string;
    onRequest: string;
    noSize: string;
    weight: string;
    pallets: string;
    vehicle: string;
    vehicles: string;
    weightPartial: string;
    waste: string;
    calculating: string;
    error: string;
    rateLimited: string;
    disclaimer: string;
  };
  vehicles: Record<string, string>;
  form: {
    heading: string;
    name: string;
    phone: string;
    phoneHint: string;
    city: string;
    message: string;
    measure: string;
    measureHint: string;
    consent: string;
    privacy: string;
    submit: string;
    sending: string;
    required: string;
    back: string;
    errors: Record<
      | "name_required"
      | "phone_invalid"
      | "consent_required"
      | "size_required"
      | "rate_limited"
      | "invalid"
      | "network",
      string
    >;
  };
  done: {
    title: string;
    text: string;
    reference: string;
    pdfSent: string;
    print: string;
    close: string;
    again: string;
  };
}

const uz: YardDictionary = {
  meta: {
    title: "Mening hovlim — hovli uchun tosh hisoblash",
    description:
      "Hovli yo'lagi, zinapoya, bordyur va fasad uchun granit tanlang: miqdor, taxminiy narx, og'irlik va mashina bir daqiqada.",
  },
  eyebrow: "Mening hovlim",
  title: "Hovlingiz uchun tosh — 3 qadamda smeta",
  subtitle:
    "Joyni tanlang, o'lchamini kiriting va toshni belgilang. Miqdor, taxminiy narx, og'irlik va mashina darhol chiqadi.",
  telegram: "Telegram botda ochish",
  steps: { zones: "Joy", sizes: "O'lcham va tosh", send: "Smeta" },
  zones: {
    heading: "Qayerga tosh kerak?",
    hint: "Bir nechta joyni birdan tanlash mumkin.",
    next: "Davom etish ({count})",
    none: "Kamida bitta joyni tanlang.",
  },
  sizes: {
    heading: "O'lcham va tosh",
    hint: "O'lchamni metrda kiriting. Toshni hozir tanlamasangiz — menejer tanlaydi.",
    m2: "m² bilan",
    dims: "Bo'yi × eni",
    area: "Maydon, m²",
    length: "Bo'yi, m",
    lengthOnly: "Uzunligi, m",
    width: "Eni, m",
    count: "Pog'onalar soni",
    stepWidth: "Pog'ona eni, m",
    depth: "Pog'ona chuqurligi, m",
    stone: "Tosh",
    managerPicks: "Menejer tanlasin",
    more: "Yana {count} ta mahsulot",
    thickness: "{value} sm",
    from: "{price} dan",
    noProducts: "Bu joy uchun mahsulot hali kiritilmagan — menejer tanlaydi.",
    unknownSize: "O'lchamni bilmaysizmi? Keyingi qadamda «Bepul o'lchab berish»ni belgilang.",
    back: "Orqaga",
    next: "Smetani ko'rish",
  },
  result: {
    heading: "Taxminiy smeta",
    product: "Tosh",
    quantity: "Miqdor",
    total: "Summa",
    grandTotal: "Jami (taxminan)",
    partial:
      "Ba'zi joylarning narxini menejer aytadi (tosh tanlanmagan yoki narxi hali kiritilmagan).",
    onRequest: "menejer aytadi",
    noSize: "o'lcham kiritilmagan",
    weight: "Og'irlik ≈ {weight} kg",
    pallets: "Paddonlar: {count}",
    vehicle: "Mashina: {name}",
    vehicles: "{count} ta mashina",
    weightPartial: "Og'irlik faqat plitkalar bo'yicha (bordyur va boshqalar menejer hisobida).",
    waste: "Miqdorga {pct}% zaxira qo'shilgan.",
    calculating: "Hisoblanmoqda…",
    error: "Hisoblab bo'lmadi. Qayta urinib ko'ring.",
    rateLimited: "So'rovlar ko'p. Bir daqiqadan keyin urinib ko'ring.",
    disclaimer: "Hisob taxminiy: aniq miqdor va narxni menejer tasdiqlaydi.",
  },
  vehicles: { isuzu: "Isuzu (5 t gacha)", kamaz: "KamAZ (15 t gacha)", fura: "Fura (22 t gacha)" },
  form: {
    heading: "Smetani menejerga yuborish",
    name: "Ismingiz",
    phone: "Telefon",
    phoneHint: "Masalan: 90 123 45 67",
    city: "Shahar yoki tuman",
    message: "Izoh (ixtiyoriy)",
    measure: "Bepul o'lchab berish",
    measureHint: "Usta kelib o'lchaydi — o'lchamni bilmasangiz shuni belgilang.",
    consent: "Ma'lumotlarim qayta ishlanishiga roziman",
    privacy: "Maxfiylik siyosati",
    submit: "Menejerga yuborish",
    sending: "Yuborilmoqda…",
    required: "majburiy",
    back: "O'lchamga qaytish",
    errors: {
      name_required: "Ismingizni yozing.",
      phone_invalid: "Telefon raqamini to'liq yozing.",
      consent_required: "Roziligingizni belgilang.",
      size_required: "Har bir joyning o'lchamini kiriting yoki «Bepul o'lchab berish»ni belgilang.",
      rate_limited: "So'rovlar ko'p. Birozdan keyin urinib ko'ring.",
      invalid: "Ma'lumotlarni tekshirib, qayta yuboring.",
      network: "Yuborib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.",
    },
  },
  done: {
    title: "Loyihangiz qabul qilindi",
    text: "Menejer tez orada bog'lanadi va smetani aniqlashtiradi.",
    reference: "So'rov raqami: {ref}",
    pdfSent: "Smeta PDF Telegram chatingizga yuborildi.",
    print: "Smetani chop etish / PDF",
    close: "Yopish",
    again: "Yangi loyiha",
  },
};

const ru: YardDictionary = {
  meta: {
    title: "Мой двор — расчёт камня для двора",
    description:
      "Подберите гранит для дорожек, лестницы, бордюра и фасада: количество, ориентировочная цена, вес и машина за минуту.",
  },
  eyebrow: "Мой двор",
  title: "Камень для вашего двора — смета за 3 шага",
  subtitle:
    "Выберите зону, укажите размер и камень. Количество, ориентировочная цена, вес и машина — сразу.",
  telegram: "Открыть в Telegram-боте",
  steps: { zones: "Зона", sizes: "Размер и камень", send: "Смета" },
  zones: {
    heading: "Где нужен камень?",
    hint: "Можно выбрать несколько зон сразу.",
    next: "Дальше ({count})",
    none: "Выберите хотя бы одну зону.",
  },
  sizes: {
    heading: "Размер и камень",
    hint: "Укажите размеры в метрах. Если не выберете камень — подберёт менеджер.",
    m2: "В м²",
    dims: "Длина × ширина",
    area: "Площадь, м²",
    length: "Длина, м",
    lengthOnly: "Длина, м",
    width: "Ширина, м",
    count: "Количество ступеней",
    stepWidth: "Ширина ступени, м",
    depth: "Глубина ступени, м",
    stone: "Камень",
    managerPicks: "Пусть подберёт менеджер",
    more: "Ещё товары: {count}",
    thickness: "{value} см",
    from: "от {price}",
    noProducts: "Для этой зоны товары ещё не добавлены — подберёт менеджер.",
    unknownSize: "Не знаете размер? На следующем шаге отметьте «Бесплатный замер».",
    back: "Назад",
    next: "Показать смету",
  },
  result: {
    heading: "Предварительная смета",
    product: "Камень",
    quantity: "Количество",
    total: "Сумма",
    grandTotal: "Итого (ориентировочно)",
    partial: "Цену некоторых зон сообщит менеджер (камень не выбран или цена ещё не указана).",
    onRequest: "уточнит менеджер",
    noSize: "размер не указан",
    weight: "Вес ≈ {weight} кг",
    pallets: "Поддонов: {count}",
    vehicle: "Машина: {name}",
    vehicles: "машин: {count}",
    weightPartial: "Вес только по плитке (бордюр и прочее посчитает менеджер).",
    waste: "К количеству добавлен запас {pct}%.",
    calculating: "Считаем…",
    error: "Не удалось посчитать. Попробуйте ещё раз.",
    rateLimited: "Слишком много запросов. Попробуйте через минуту.",
    disclaimer: "Расчёт ориентировочный: точное количество и цену подтвердит менеджер.",
  },
  vehicles: { isuzu: "Isuzu (до 5 т)", kamaz: "КамАЗ (до 15 т)", fura: "Фура (до 22 т)" },
  form: {
    heading: "Отправить смету менеджеру",
    name: "Ваше имя",
    phone: "Телефон",
    phoneHint: "Например: 90 123 45 67",
    city: "Город или район",
    message: "Комментарий (необязательно)",
    measure: "Бесплатный замер",
    measureHint: "Мастер приедет и замерит — отметьте, если не знаете размеры.",
    consent: "Согласен(на) на обработку моих данных",
    privacy: "Политика конфиденциальности",
    submit: "Отправить менеджеру",
    sending: "Отправляем…",
    required: "обязательно",
    back: "Вернуться к размерам",
    errors: {
      name_required: "Укажите имя.",
      phone_invalid: "Укажите номер телефона полностью.",
      consent_required: "Отметьте согласие.",
      size_required: "Укажите размеры каждой зоны или отметьте «Бесплатный замер».",
      rate_limited: "Слишком много запросов. Попробуйте чуть позже.",
      invalid: "Проверьте данные и отправьте ещё раз.",
      network: "Не удалось отправить. Проверьте интернет и попробуйте снова.",
    },
  },
  done: {
    title: "Проект принят",
    text: "Менеджер скоро свяжется с вами и уточнит смету.",
    reference: "Номер заявки: {ref}",
    pdfSent: "Смета в PDF отправлена в ваш чат Telegram.",
    print: "Распечатать смету / PDF",
    close: "Закрыть",
    again: "Новый проект",
  },
};

const en: YardDictionary = {
  meta: {
    title: "My yard — stone calculator for your yard",
    description:
      "Pick granite for paths, stairs, curbs and facades: quantity, approximate price, weight and truck in a minute.",
  },
  eyebrow: "My yard",
  title: "Stone for your yard — an estimate in 3 steps",
  subtitle:
    "Choose the zones, enter the size and pick the stone. Quantity, approximate price, weight and truck right away.",
  telegram: "Open in our Telegram bot",
  steps: { zones: "Zone", sizes: "Size and stone", send: "Estimate" },
  zones: {
    heading: "Where do you need stone?",
    hint: "You can select several zones at once.",
    next: "Continue ({count})",
    none: "Select at least one zone.",
  },
  sizes: {
    heading: "Size and stone",
    hint: "Enter sizes in metres. If you don't pick a stone, the manager will.",
    m2: "In m²",
    dims: "Length × width",
    area: "Area, m²",
    length: "Length, m",
    lengthOnly: "Length, m",
    width: "Width, m",
    count: "Number of steps",
    stepWidth: "Step width, m",
    depth: "Step depth, m",
    stone: "Stone",
    managerPicks: "Let the manager choose",
    more: "{count} more products",
    thickness: "{value} cm",
    from: "from {price}",
    noProducts: "No products for this zone yet — the manager will pick one.",
    unknownSize: "Don't know the size? Tick “Free measuring visit” on the next step.",
    back: "Back",
    next: "See the estimate",
  },
  result: {
    heading: "Preliminary estimate",
    product: "Stone",
    quantity: "Quantity",
    total: "Amount",
    grandTotal: "Total (approx.)",
    partial: "The manager will quote some zones (no stone chosen or no price listed yet).",
    onRequest: "on request",
    noSize: "no size entered",
    weight: "Weight ≈ {weight} kg",
    pallets: "Pallets: {count}",
    vehicle: "Truck: {name}",
    vehicles: "{count} trucks",
    weightPartial:
      "Weight covers tiles only (curbs and other items are calculated by the manager).",
    waste: "A {pct}% reserve is included in the quantity.",
    calculating: "Calculating…",
    error: "Couldn't calculate. Please try again.",
    rateLimited: "Too many requests. Try again in a minute.",
    disclaimer: "This is an estimate: the manager will confirm the exact quantity and price.",
  },
  vehicles: {
    isuzu: "Isuzu (up to 5 t)",
    kamaz: "KamAZ (up to 15 t)",
    fura: "Semi-truck (up to 22 t)",
  },
  form: {
    heading: "Send the estimate to a manager",
    name: "Your name",
    phone: "Phone",
    phoneHint: "For example: +998 90 123 45 67",
    city: "City or district",
    message: "Comment (optional)",
    measure: "Free measuring visit",
    measureHint: "A specialist will come and measure — tick this if you don't know the sizes.",
    consent: "I agree to the processing of my data",
    privacy: "Privacy policy",
    submit: "Send to a manager",
    sending: "Sending…",
    required: "required",
    back: "Back to sizes",
    errors: {
      name_required: "Enter your name.",
      phone_invalid: "Enter the full phone number.",
      consent_required: "Please tick the consent box.",
      size_required: "Enter the size of each zone or tick “Free measuring visit”.",
      rate_limited: "Too many requests. Try again a little later.",
      invalid: "Check the details and send again.",
      network: "Couldn't send. Check your connection and try again.",
    },
  },
  done: {
    title: "Your project has been received",
    text: "A manager will contact you soon to confirm the estimate.",
    reference: "Request number: {ref}",
    pdfSent: "The PDF estimate has been sent to your Telegram chat.",
    print: "Print the estimate / PDF",
    close: "Close",
    again: "New project",
  },
};

const tr: YardDictionary = {
  meta: {
    title: "Bahçem — bahçe için taş hesaplama",
    description:
      "Yollar, merdiven, bordür ve cephe için granit seçin: miktar, yaklaşık fiyat, ağırlık ve araç bir dakikada.",
  },
  eyebrow: "Bahçem",
  title: "Bahçeniz için taş — 3 adımda tahmini teklif",
  subtitle:
    "Alanı seçin, ölçüyü girin ve taşı belirleyin. Miktar, yaklaşık fiyat, ağırlık ve araç hemen hesaplanır.",
  telegram: "Telegram botunda aç",
  steps: { zones: "Alan", sizes: "Ölçü ve taş", send: "Teklif" },
  zones: {
    heading: "Taş nereye lazım?",
    hint: "Birden fazla alan seçebilirsiniz.",
    next: "Devam ({count})",
    none: "En az bir alan seçin.",
  },
  sizes: {
    heading: "Ölçü ve taş",
    hint: "Ölçüleri metre olarak girin. Taş seçmezseniz yöneticimiz seçer.",
    m2: "m² olarak",
    dims: "Uzunluk × genişlik",
    area: "Alan, m²",
    length: "Uzunluk, m",
    lengthOnly: "Uzunluk, m",
    width: "Genişlik, m",
    count: "Basamak sayısı",
    stepWidth: "Basamak genişliği, m",
    depth: "Basamak derinliği, m",
    stone: "Taş",
    managerPicks: "Yönetici seçsin",
    more: "{count} ürün daha",
    thickness: "{value} cm",
    from: "{price}'dan başlayan",
    noProducts: "Bu alan için henüz ürün eklenmedi — yönetici seçecek.",
    unknownSize: "Ölçüyü bilmiyor musunuz? Sonraki adımda «Ücretsiz ölçüm»ü işaretleyin.",
    back: "Geri",
    next: "Teklifi gör",
  },
  result: {
    heading: "Tahmini teklif",
    product: "Taş",
    quantity: "Miktar",
    total: "Tutar",
    grandTotal: "Toplam (yaklaşık)",
    partial:
      "Bazı alanların fiyatını yönetici bildirecek (taş seçilmedi veya fiyat henüz girilmedi).",
    onRequest: "yönetici bildirir",
    noSize: "ölçü girilmedi",
    weight: "Ağırlık ≈ {weight} kg",
    pallets: "Palet: {count}",
    vehicle: "Araç: {name}",
    vehicles: "{count} araç",
    weightPartial: "Ağırlık yalnızca plakalar için (bordür vb. yönetici hesaplar).",
    waste: "Miktara %{pct} yedek eklendi.",
    calculating: "Hesaplanıyor…",
    error: "Hesaplanamadı. Tekrar deneyin.",
    rateLimited: "Çok fazla istek. Bir dakika sonra deneyin.",
    disclaimer: "Hesap yaklaşıktır: kesin miktarı ve fiyatı yönetici onaylar.",
  },
  vehicles: {
    isuzu: "Isuzu (5 t'a kadar)",
    kamaz: "KamAZ (15 t'a kadar)",
    fura: "Tır (22 t'a kadar)",
  },
  form: {
    heading: "Teklifi yöneticiye gönder",
    name: "Adınız",
    phone: "Telefon",
    phoneHint: "Örnek: +998 90 123 45 67",
    city: "Şehir veya ilçe",
    message: "Not (isteğe bağlı)",
    measure: "Ücretsiz ölçüm",
    measureHint: "Usta gelip ölçer — ölçüleri bilmiyorsanız işaretleyin.",
    consent: "Verilerimin işlenmesini kabul ediyorum",
    privacy: "Gizlilik politikası",
    submit: "Yöneticiye gönder",
    sending: "Gönderiliyor…",
    required: "zorunlu",
    back: "Ölçülere dön",
    errors: {
      name_required: "Adınızı yazın.",
      phone_invalid: "Telefon numarasını eksiksiz yazın.",
      consent_required: "Onay kutusunu işaretleyin.",
      size_required: "Her alanın ölçüsünü girin veya «Ücretsiz ölçüm»ü işaretleyin.",
      rate_limited: "Çok fazla istek. Biraz sonra deneyin.",
      invalid: "Bilgileri kontrol edip tekrar gönderin.",
      network: "Gönderilemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.",
    },
  },
  done: {
    title: "Projeniz alındı",
    text: "Yöneticimiz kısa süre içinde sizinle iletişime geçip teklifi netleştirecek.",
    reference: "Talep numarası: {ref}",
    pdfSent: "PDF teklif Telegram sohbetinize gönderildi.",
    print: "Teklifi yazdır / PDF",
    close: "Kapat",
    again: "Yeni proje",
  },
};

const zh: YardDictionary = {
  meta: {
    title: "我的庭院 — 庭院石材计算",
    description: "为小路、台阶、路缘和外墙挑选花岗岩：一分钟算出数量、参考价格、重量和所需车辆。",
  },
  eyebrow: "我的庭院",
  title: "为您的庭院选石材 — 3 步得到估算",
  subtitle: "选择区域，输入尺寸并选择石材，立即得到数量、参考价格、重量和车辆。",
  telegram: "在 Telegram 机器人中打开",
  steps: { zones: "区域", sizes: "尺寸和石材", send: "估算" },
  zones: {
    heading: "哪里需要石材？",
    hint: "可以同时选择多个区域。",
    next: "继续（{count}）",
    none: "请至少选择一个区域。",
  },
  sizes: {
    heading: "尺寸和石材",
    hint: "请以米为单位输入尺寸。如不选择石材，由经理为您挑选。",
    m2: "按 m²",
    dims: "长 × 宽",
    area: "面积，m²",
    length: "长度，米",
    lengthOnly: "长度，米",
    width: "宽度，米",
    count: "台阶数量",
    stepWidth: "台阶宽度，米",
    depth: "台阶深度，米",
    stone: "石材",
    managerPicks: "由经理挑选",
    more: "另有 {count} 个产品",
    thickness: "{value} 厘米",
    from: "{price} 起",
    noProducts: "该区域暂无产品 — 由经理为您挑选。",
    unknownSize: "不知道尺寸？在下一步勾选「免费上门测量」。",
    back: "返回",
    next: "查看估算",
  },
  result: {
    heading: "初步估算",
    product: "石材",
    quantity: "数量",
    total: "金额",
    grandTotal: "合计（参考）",
    partial: "部分区域的价格由经理告知（未选择石材或尚未标价）。",
    onRequest: "待经理报价",
    noSize: "未输入尺寸",
    weight: "重量 ≈ {weight} 公斤",
    pallets: "托盘：{count}",
    vehicle: "车辆：{name}",
    vehicles: "{count} 辆车",
    weightPartial: "重量仅含板材（路缘石等由经理计算）。",
    waste: "数量已包含 {pct}% 余量。",
    calculating: "计算中…",
    error: "无法计算，请重试。",
    rateLimited: "请求过多，请一分钟后再试。",
    disclaimer: "此为估算：准确数量和价格由经理确认。",
  },
  vehicles: {
    isuzu: "五十铃（5 吨以内）",
    kamaz: "卡玛斯（15 吨以内）",
    fura: "半挂车（22 吨以内）",
  },
  form: {
    heading: "将估算发送给经理",
    name: "您的姓名",
    phone: "电话",
    phoneHint: "例如：+998 90 123 45 67",
    city: "城市或区",
    message: "备注（可选）",
    measure: "免费上门测量",
    measureHint: "师傅上门测量 — 不知道尺寸请勾选。",
    consent: "我同意处理我的个人数据",
    privacy: "隐私政策",
    submit: "发送给经理",
    sending: "发送中…",
    required: "必填",
    back: "返回尺寸",
    errors: {
      name_required: "请输入姓名。",
      phone_invalid: "请输入完整的电话号码。",
      consent_required: "请勾选同意。",
      size_required: "请输入每个区域的尺寸，或勾选「免费上门测量」。",
      rate_limited: "请求过多，请稍后再试。",
      invalid: "请检查信息后重新发送。",
      network: "发送失败，请检查网络后重试。",
    },
  },
  done: {
    title: "您的方案已收到",
    text: "经理将很快与您联系并确认估算。",
    reference: "申请编号：{ref}",
    pdfSent: "PDF 估算已发送到您的 Telegram 聊天。",
    print: "打印估算 / PDF",
    close: "关闭",
    again: "新方案",
  },
};

const YARD: Record<Locale, YardDictionary> = { uz, ru, en, tr, zh };

export function getYardDictionary(locale: Locale): YardDictionary {
  return YARD[locale];
}
