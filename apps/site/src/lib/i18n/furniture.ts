/**
 * "Mening mebelim" sahifasi matnlari (5 til). Asosiy lug'atlardan alohida: sahifa mustaqil
 * modul (`furniture`), boshqa sahifalar matnlariga bog'lanmaydi.
 */

import type { Locale } from "./locales";

export interface FurnitureDictionary {
  meta: { title: string; description: string };
  eyebrow: string;
  title: string;
  subtitle: string;
  steps: { choose: string; size: string; order: string };
  gallery: { sheetBadge: string; consultBadge: string };
  kinds: Record<string, string>;
  params: { L: string; H: string; D: string; unit: string; style: string };
  result: {
    heading: string;
    approx: string;
    parts: string;
    sheets: string;
    sheetsUnit: string;
    kinds: Record<string, string>;
    price: string;
    priceOnRequest: string;
    calculating: string;
    error: string;
    range: string;
    rateLimited: string;
    partTooLarge: string;
    disclaimer: string;
  };
  preview: { label: string };
  consult: { heading: string; text: string };
  form: {
    heading: string;
    name: string;
    phone: string;
    phoneHint: string;
    city: string;
    message: string;
    payment: string;
    payments: Record<"cash" | "uzum_nasiya" | "alif_nasiya", string>;
    nasiyaNote: string;
    consent: string;
    privacyLink: string;
    required: string;
    submit: string;
    sending: string;
    success: string;
    successNasiya: string;
    errors: Record<
      | "name_required"
      | "phone_invalid"
      | "consent_required"
      | "payment_unavailable"
      | "range"
      | "rate_limited"
      | "invalid"
      | "network",
      string
    >;
    honeypot: string;
  };
  empty: string;
  /** Katalog: xonalar, modullar, to'plamlar (alohida obyekt — pastda, har til uchun). */
  catalog: FurnitureCatalogDictionary;
}

export interface FurnitureCatalogDictionary {
  meta: { title: string; description: string; node: string; set: string };
  hero: { eyebrow: string; title: string; subtitle: string; rooms: string; design: string };
  rooms: { title: string; subtitle: string };
  categories: { title: string; subtitle: string };
  popular: { title: string; subtitle: string; prev: string; next: string };
  design: { eyebrow: string };
  crumbs: { home: string; catalog: string };
  productsCount: string;
  setsCount: string;
  itemsCount: string;
  products: string;
  nodeCollections: string;
  emptyNode: string;
  emptyCatalog: string;
  priceOnRequest: string;
  perUnit: string;
  units: Record<string, string>;
  pagination: { label: string; prev: string; next: string; page: string };
  set: {
    composition: string;
    optional: string;
    decrease: string;
    increase: string;
    qtyLabel: string;
    unitPrice: string;
    total: string;
    totalOnRequest: string;
    updating: string;
    quoteError: string;
    installment: string;
    installmentNote: string;
    order: string;
    orderHeading: string;
    close: string;
    characteristics: string;
    delivery: string;
    photo: string;
    photos: string;
    empty: string;
    selected: string;
    priceLabel: string;
    viewSet: string;
  };
}

const uz: BaseDictionary = {
  meta: {
    title: "Mening mebelim — shkaf, oshxona, stol o'lcham bo'yicha",
    description:
      "Shablonni tanlang, o'lchamni kiriting — LDSP va fanera listlari soni hamda taxminiy narx darhol hisoblanadi. Oldindan buyurtma, Uzum Nasiya va Alif Nasiya.",
  },
  eyebrow: "Mening mebelim",
  title: "Mebelingizni o'zingiz loyihalang",
  subtitle:
    "Shkaf, oshxona yoki stol shablonini tanlang, o'lcham va uslubni belgilang. Tizim nechta LDSP va fanera listi kerakligini va taxminiy narxni hisoblaydi.",
  steps: { choose: "1. Shablon", size: "2. O'lcham va uslub", order: "3. Buyurtma" },
  gallery: { sheetBadge: "Listlar hisobi", consultBadge: "Narx so'rov bo'yicha" },
  kinds: {
    wardrobe: "Shkaf",
    kitchen: "Oshxona",
    table: "Stol",
    shelf: "Tokcha",
    dresser: "Komod",
    bed: "Karavot",
    sofa: "Divan",
    armchair: "Kreslo",
    other: "Mebel",
  },
  params: { L: "Eni", H: "Balandligi", D: "Chuqurligi", unit: "sm", style: "Uslub" },
  result: {
    heading: "Taxminiy hisob",
    approx: "taxminiy",
    parts: "Detallar",
    sheets: "Listlar",
    sheetsUnit: "ta",
    kinds: { ldsp: "LDSP", plywood: "Fanera", mdf: "MDF", hdf: "HDF", other: "Boshqa" },
    price: "Taxminiy narx",
    priceOnRequest: "Narxni menejer aytadi",
    calculating: "Hisoblanmoqda…",
    error: "Hisoblab bo'lmadi. Birozdan keyin qayta urinib ko'ring.",
    range: "O'lcham ruxsat etilgan chegaradan tashqarida.",
    rateLimited: "Juda tez-tez so'rov. Bir daqiqadan keyin urinib ko'ring.",
    partTooLarge: "Ba'zi detallar listdan katta — ular ulab yasaladi, menejer aniqlashtiradi.",
    disclaimer:
      "Hisob taxminiy: furnitura, yetkazish va o'rnatish kirmagan bo'lishi mumkin. Aniq narxni menejer tasdiqlaydi.",
  },
  preview: { label: "{name} eskizi: eni {L} sm, balandligi {H} sm, chuqurligi {D} sm" },
  consult: {
    heading: "Bu mebel listlar bo'yicha hisoblanmaydi",
    text: "Divan va kreslo yumshoq mebel — o'lcham, mato va karkasga qarab narxni menejer aytadi. So'rov qoldiring.",
  },
  form: {
    heading: "Oldindan buyurtma",
    name: "Ismingiz",
    phone: "Telefon",
    phoneHint: "Masalan: 90 123 45 67",
    city: "Shahar / tuman",
    message: "Izoh",
    payment: "To'lov usuli",
    payments: {
      cash: "Naqd yoki o'tkazma",
      uzum_nasiya: "Uzum Nasiya — bo'lib to'lash",
      alif_nasiya: "Alif Nasiya — bo'lib to'lash",
    },
    nasiyaNote:
      "Bo'lib to'lash arizasini menejer siz bilan gaplashib rasmiylashtiradi. Tasdiq provayderga bog'liq.",
    consent: "Ma'lumotlarimni buyurtmani rasmiylashtirish uchun qayta ishlashga roziman.",
    privacyLink: "Maxfiylik siyosati",
    required: "majburiy",
    submit: "Oldindan buyurtma berish",
    sending: "Yuborilmoqda…",
    success: "Rahmat! Buyurtmangiz qabul qilindi ({ref}). Menejer tez orada qo'ng'iroq qiladi.",
    successNasiya:
      "Rahmat! Buyurtmangiz qabul qilindi ({ref}). Menejer qo'ng'iroq qilib, bo'lib to'lash arizasini rasmiylashtiradi.",
    errors: {
      name_required: "Ismingizni yozing.",
      phone_invalid: "Telefon raqamini to'liq yozing.",
      consent_required: "Rozilik belgisini qo'ying.",
      payment_unavailable: "Bu to'lov usuli hozir mavjud emas.",
      range: "O'lchamni tekshiring.",
      rate_limited: "Juda ko'p urinish. Birozdan keyin qayta yuboring.",
      invalid: "Ma'lumotlarni tekshiring.",
      network: "Yuborib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.",
    },
    honeypot: "Bu maydonni to'ldirmang",
  },
  empty: "Hozircha shablonlar yo'q.",
};

const ru: BaseDictionary = {
  meta: {
    title: "Моя мебель — шкаф, кухня, стол по вашим размерам",
    description:
      "Выберите шаблон и размеры — сразу рассчитаем количество листов ЛДСП и фанеры и ориентировочную цену. Предзаказ, Uzum Nasiya и Alif Nasiya.",
  },
  eyebrow: "Моя мебель",
  title: "Спроектируйте мебель сами",
  subtitle:
    "Выберите шаблон шкафа, кухни или стола, задайте размеры и стиль. Система посчитает, сколько листов ЛДСП и фанеры нужно, и ориентировочную цену.",
  steps: { choose: "1. Шаблон", size: "2. Размеры и стиль", order: "3. Заказ" },
  gallery: { sheetBadge: "Расчёт листов", consultBadge: "Цена по запросу" },
  kinds: {
    wardrobe: "Шкаф",
    kitchen: "Кухня",
    table: "Стол",
    shelf: "Стеллаж",
    dresser: "Комод",
    bed: "Кровать",
    sofa: "Диван",
    armchair: "Кресло",
    other: "Мебель",
  },
  params: { L: "Ширина", H: "Высота", D: "Глубина", unit: "см", style: "Стиль" },
  result: {
    heading: "Ориентировочный расчёт",
    approx: "ориентировочно",
    parts: "Детали",
    sheets: "Листы",
    sheetsUnit: "шт.",
    kinds: { ldsp: "ЛДСП", plywood: "Фанера", mdf: "МДФ", hdf: "ХДФ", other: "Другое" },
    price: "Ориентировочная цена",
    priceOnRequest: "Цену сообщит менеджер",
    calculating: "Считаем…",
    error: "Не удалось рассчитать. Попробуйте чуть позже.",
    range: "Размер вне допустимого диапазона.",
    rateLimited: "Слишком частые запросы. Попробуйте через минуту.",
    partTooLarge: "Некоторые детали больше листа — их стыкуют, менеджер уточнит.",
    disclaimer:
      "Расчёт ориентировочный: фурнитура, доставка и монтаж могут быть не включены. Точную цену подтвердит менеджер.",
  },
  preview: { label: "Эскиз «{name}»: ширина {L} см, высота {H} см, глубина {D} см" },
  consult: {
    heading: "Эта мебель не считается по листам",
    text: "Диваны и кресла — мягкая мебель: цену по размеру, ткани и каркасу назовёт менеджер. Оставьте заявку.",
  },
  form: {
    heading: "Предзаказ",
    name: "Ваше имя",
    phone: "Телефон",
    phoneHint: "Например: 90 123 45 67",
    city: "Город / район",
    message: "Комментарий",
    payment: "Способ оплаты",
    payments: {
      cash: "Наличные или перевод",
      uzum_nasiya: "Uzum Nasiya — рассрочка",
      alif_nasiya: "Alif Nasiya — рассрочка",
    },
    nasiyaNote:
      "Заявку на рассрочку менеджер оформит вместе с вами. Одобрение зависит от провайдера.",
    consent: "Согласен на обработку моих данных для оформления заказа.",
    privacyLink: "Политика конфиденциальности",
    required: "обязательно",
    submit: "Оформить предзаказ",
    sending: "Отправляем…",
    success: "Спасибо! Заказ принят ({ref}). Менеджер скоро позвонит.",
    successNasiya:
      "Спасибо! Заказ принят ({ref}). Менеджер позвонит и оформит заявку на рассрочку.",
    errors: {
      name_required: "Укажите имя.",
      phone_invalid: "Укажите номер телефона полностью.",
      consent_required: "Отметьте согласие.",
      payment_unavailable: "Этот способ оплаты сейчас недоступен.",
      range: "Проверьте размеры.",
      rate_limited: "Слишком много попыток. Отправьте чуть позже.",
      invalid: "Проверьте данные.",
      network: "Не удалось отправить. Проверьте интернет и попробуйте снова.",
    },
    honeypot: "Не заполняйте это поле",
  },
  empty: "Шаблонов пока нет.",
};

const en: BaseDictionary = {
  meta: {
    title: "My furniture — wardrobes, kitchens and tables made to size",
    description:
      "Pick a template and enter the size — we instantly estimate the number of chipboard and plywood sheets and an approximate price. Pre-order, Uzum Nasiya and Alif Nasiya.",
  },
  eyebrow: "My furniture",
  title: "Design your own furniture",
  subtitle:
    "Choose a wardrobe, kitchen or table template, set the size and style. The system estimates how many chipboard and plywood sheets are needed and an approximate price.",
  steps: { choose: "1. Template", size: "2. Size and style", order: "3. Order" },
  gallery: { sheetBadge: "Sheet estimate", consultBadge: "Price on request" },
  kinds: {
    wardrobe: "Wardrobe",
    kitchen: "Kitchen",
    table: "Table",
    shelf: "Shelving",
    dresser: "Dresser",
    bed: "Bed",
    sofa: "Sofa",
    armchair: "Armchair",
    other: "Furniture",
  },
  params: { L: "Width", H: "Height", D: "Depth", unit: "cm", style: "Style" },
  result: {
    heading: "Approximate estimate",
    approx: "approximate",
    parts: "Parts",
    sheets: "Sheets",
    sheetsUnit: "pcs",
    kinds: { ldsp: "Chipboard", plywood: "Plywood", mdf: "MDF", hdf: "HDF", other: "Other" },
    price: "Approximate price",
    priceOnRequest: "A manager will quote the price",
    calculating: "Calculating…",
    error: "Could not calculate. Please try again shortly.",
    range: "The size is outside the allowed range.",
    rateLimited: "Too many requests. Please try again in a minute.",
    partTooLarge: "Some parts are larger than a sheet — they are joined; a manager will confirm.",
    disclaimer:
      "Approximate: hardware, delivery and installation may not be included. A manager confirms the exact price.",
  },
  preview: { label: "Sketch of {name}: width {L} cm, height {H} cm, depth {D} cm" },
  consult: {
    heading: "This item is not calculated by sheets",
    text: "Sofas and armchairs are upholstered furniture — a manager quotes the price by size, fabric and frame. Leave a request.",
  },
  form: {
    heading: "Pre-order",
    name: "Your name",
    phone: "Phone",
    phoneHint: "e.g. +998 90 123 45 67",
    city: "City / district",
    message: "Comment",
    payment: "Payment method",
    payments: {
      cash: "Cash or bank transfer",
      uzum_nasiya: "Uzum Nasiya — instalments",
      alif_nasiya: "Alif Nasiya — instalments",
    },
    nasiyaNote:
      "A manager will complete the instalment application with you. Approval depends on the provider.",
    consent: "I agree to the processing of my data to complete the order.",
    privacyLink: "Privacy policy",
    required: "required",
    submit: "Place pre-order",
    sending: "Sending…",
    success: "Thank you! Your order is received ({ref}). A manager will call you soon.",
    successNasiya:
      "Thank you! Your order is received ({ref}). A manager will call to complete the instalment application.",
    errors: {
      name_required: "Please enter your name.",
      phone_invalid: "Please enter the full phone number.",
      consent_required: "Please tick the consent box.",
      payment_unavailable: "This payment method is not available now.",
      range: "Please check the size.",
      rate_limited: "Too many attempts. Please try again later.",
      invalid: "Please check the details.",
      network: "Could not send. Check your connection and try again.",
    },
    honeypot: "Leave this field empty",
  },
  empty: "No templates yet.",
};

const tr: BaseDictionary = {
  meta: {
    title: "Mobilyam — ölçüye göre gardırop, mutfak ve masa",
    description:
      "Şablonu seçin, ölçüleri girin — gereken yonga levha ve kontrplak sayısı ile yaklaşık fiyat anında hesaplanır. Ön sipariş, Uzum Nasiya ve Alif Nasiya.",
  },
  eyebrow: "Mobilyam",
  title: "Mobilyanızı kendiniz tasarlayın",
  subtitle:
    "Gardırop, mutfak veya masa şablonu seçin, ölçü ve stili belirleyin. Sistem kaç levha yonga levha ve kontrplak gerektiğini ve yaklaşık fiyatı hesaplar.",
  steps: { choose: "1. Şablon", size: "2. Ölçü ve stil", order: "3. Sipariş" },
  gallery: { sheetBadge: "Levha hesabı", consultBadge: "Fiyat talep üzerine" },
  kinds: {
    wardrobe: "Gardırop",
    kitchen: "Mutfak",
    table: "Masa",
    shelf: "Raf",
    dresser: "Şifonyer",
    bed: "Yatak",
    sofa: "Kanepe",
    armchair: "Koltuk",
    other: "Mobilya",
  },
  params: { L: "Genişlik", H: "Yükseklik", D: "Derinlik", unit: "cm", style: "Stil" },
  result: {
    heading: "Yaklaşık hesap",
    approx: "yaklaşık",
    parts: "Parçalar",
    sheets: "Levhalar",
    sheetsUnit: "adet",
    kinds: {
      ldsp: "Yonga levha",
      plywood: "Kontrplak",
      mdf: "MDF",
      hdf: "HDF",
      other: "Diğer",
    },
    price: "Yaklaşık fiyat",
    priceOnRequest: "Fiyatı yetkili bildirir",
    calculating: "Hesaplanıyor…",
    error: "Hesaplanamadı. Lütfen biraz sonra tekrar deneyin.",
    range: "Ölçü izin verilen aralığın dışında.",
    rateLimited: "Çok sık istek. Bir dakika sonra deneyin.",
    partTooLarge: "Bazı parçalar levhadan büyük — birleştirilir, yetkili netleştirir.",
    disclaimer:
      "Hesap yaklaşıktır: aksesuar, teslimat ve montaj dahil olmayabilir. Kesin fiyatı yetkili onaylar.",
  },
  preview: { label: "{name} taslağı: genişlik {L} cm, yükseklik {H} cm, derinlik {D} cm" },
  consult: {
    heading: "Bu ürün levha ile hesaplanmaz",
    text: "Kanepe ve koltuk döşemeli mobilyadır — fiyatı ölçü, kumaş ve iskelete göre yetkili bildirir. Talep bırakın.",
  },
  form: {
    heading: "Ön sipariş",
    name: "Adınız",
    phone: "Telefon",
    phoneHint: "Örn. +998 90 123 45 67",
    city: "Şehir / ilçe",
    message: "Not",
    payment: "Ödeme yöntemi",
    payments: {
      cash: "Nakit veya havale",
      uzum_nasiya: "Uzum Nasiya — taksit",
      alif_nasiya: "Alif Nasiya — taksit",
    },
    nasiyaNote: "Taksit başvurusunu yetkili sizinle birlikte yapar. Onay sağlayıcıya bağlıdır.",
    consent: "Siparişin işlenmesi için verilerimin kullanılmasını kabul ediyorum.",
    privacyLink: "Gizlilik politikası",
    required: "zorunlu",
    submit: "Ön sipariş ver",
    sending: "Gönderiliyor…",
    success: "Teşekkürler! Siparişiniz alındı ({ref}). Yetkili kısa sürede arayacak.",
    successNasiya:
      "Teşekkürler! Siparişiniz alındı ({ref}). Yetkili arayıp taksit başvurusunu tamamlayacak.",
    errors: {
      name_required: "Adınızı yazın.",
      phone_invalid: "Telefon numarasını tam yazın.",
      consent_required: "Onay kutusunu işaretleyin.",
      payment_unavailable: "Bu ödeme yöntemi şu anda kullanılamıyor.",
      range: "Ölçüleri kontrol edin.",
      rate_limited: "Çok fazla deneme. Biraz sonra tekrar gönderin.",
      invalid: "Bilgileri kontrol edin.",
      network: "Gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.",
    },
    honeypot: "Bu alanı boş bırakın",
  },
  empty: "Henüz şablon yok.",
};

const zh: BaseDictionary = {
  meta: {
    title: "我的家具 — 按尺寸定制衣柜、橱柜和桌子",
    description:
      "选择模板并输入尺寸，立即估算所需刨花板和胶合板张数及大致价格。可预订，支持 Uzum Nasiya 和 Alif Nasiya 分期付款。",
  },
  eyebrow: "我的家具",
  title: "自己设计家具",
  subtitle:
    "选择衣柜、橱柜或桌子模板，设置尺寸和风格。系统会估算所需刨花板和胶合板的张数以及大致价格。",
  steps: { choose: "1. 模板", size: "2. 尺寸和风格", order: "3. 下单" },
  gallery: { sheetBadge: "板材计算", consultBadge: "价格面议" },
  kinds: {
    wardrobe: "衣柜",
    kitchen: "橱柜",
    table: "桌子",
    shelf: "置物架",
    dresser: "五斗柜",
    bed: "床",
    sofa: "沙发",
    armchair: "扶手椅",
    other: "家具",
  },
  params: { L: "宽度", H: "高度", D: "深度", unit: "厘米", style: "风格" },
  result: {
    heading: "估算结果",
    approx: "估算",
    parts: "部件",
    sheets: "板材",
    sheetsUnit: "张",
    kinds: { ldsp: "刨花板", plywood: "胶合板", mdf: "中密度板", hdf: "高密度板", other: "其他" },
    price: "大致价格",
    priceOnRequest: "价格由经理报价",
    calculating: "计算中…",
    error: "无法计算，请稍后再试。",
    range: "尺寸超出允许范围。",
    rateLimited: "请求过于频繁，请一分钟后再试。",
    partTooLarge: "部分部件大于整张板材，需要拼接，经理会进一步确认。",
    disclaimer: "此为估算：可能不含五金、运输和安装。准确价格由经理确认。",
  },
  preview: { label: "{name} 草图：宽 {L} 厘米，高 {H} 厘米，深 {D} 厘米" },
  consult: {
    heading: "此类家具不按板材计算",
    text: "沙发和扶手椅属于软体家具，价格由经理根据尺寸、面料和框架报价。请留下需求。",
  },
  form: {
    heading: "预订",
    name: "您的姓名",
    phone: "电话",
    phoneHint: "例如：+998 90 123 45 67",
    city: "城市 / 区",
    message: "备注",
    payment: "付款方式",
    payments: {
      cash: "现金或转账",
      uzum_nasiya: "Uzum Nasiya 分期付款",
      alif_nasiya: "Alif Nasiya 分期付款",
    },
    nasiyaNote: "分期申请将由经理与您一起办理，是否批准取决于服务商。",
    consent: "我同意为办理订单处理我的个人数据。",
    privacyLink: "隐私政策",
    required: "必填",
    submit: "提交预订",
    sending: "发送中…",
    success: "谢谢！订单已收到（{ref}）。经理会尽快致电。",
    successNasiya: "谢谢！订单已收到（{ref}）。经理会致电为您办理分期申请。",
    errors: {
      name_required: "请填写姓名。",
      phone_invalid: "请填写完整的电话号码。",
      consent_required: "请勾选同意。",
      payment_unavailable: "该付款方式暂不可用。",
      range: "请检查尺寸。",
      rate_limited: "尝试次数过多，请稍后再提交。",
      invalid: "请检查填写内容。",
      network: "发送失败，请检查网络后重试。",
    },
    honeypot: "请勿填写此字段",
  },
  empty: "暂无模板。",
};

const CATALOG: Record<Locale, FurnitureCatalogDictionary> = {
  uz: {
    meta: {
      title: "Mebel katalogi — xonalar, modullar va to'plamlar",
      description:
        "Yotoqxona, mehmonxona, bolalar xonasi va oshxona uchun mebel: tayyor to'plamlar, alohida modullar, bo'lib to'lash va o'lcham bo'yicha loyihalash.",
      node: "{name} — mebel katalogi: narxlar, to'plamlar va bo'lib to'lash.",
      set: "{name}: to'plam tarkibini o'zingiz tanlang, narx darhol qayta hisoblanadi. Bo'lib to'lash mumkin.",
    },
    hero: {
      eyebrow: "Mening mebelim",
      title: "Uyingiz uchun mebel — xonalar bo'yicha",
      subtitle:
        "Tayyor to'plamni tanlang va tarkibini o'zingizga moslang yoki mebelni o'z o'lchamingizda loyihalang.",
      rooms: "Xonalarni ko'rish",
      design: "O'zingiz loyihalang",
    },
    rooms: { title: "Xonalar", subtitle: "Har bir xona uchun to'plamlar va alohida buyumlar." },
    categories: { title: "Modullar", subtitle: "Kerakli buyumni turi bo'yicha toping." },
    popular: {
      title: "Ommabop modellar",
      subtitle: "Mijozlar ko'p tanlaydigan to'plamlar.",
      prev: "Oldingi modellar",
      next: "Keyingi modellar",
    },
    design: { eyebrow: "O'zingiz loyihalang" },
    crumbs: { home: "Bosh sahifa", catalog: "Mebel" },
    productsCount: "{count} ta mahsulot",
    setsCount: "{count} ta to'plam",
    itemsCount: "{count} ta buyum",
    products: "Mahsulotlar",
    nodeCollections: "To'plamlar",
    emptyNode:
      "Bu bo'limga mahsulotlar tez orada qo'shiladi. Savolingiz bo'lsa — menejerga yozing.",
    emptyCatalog: "Katalog to'ldirilmoqda.",
    priceOnRequest: "Narxni menejer aytadi",
    perUnit: "/ {unit}",
    units: { pcs: "dona", set: "to'plam", m2: "m²", m: "m" },
    pagination: { label: "Sahifalar", prev: "Oldingi", next: "Keyingi", page: "{page}-sahifa" },
    set: {
      composition: "To'plam tarkibi",
      optional: "ixtiyoriy",
      decrease: "{name}: bittaga kamaytirish",
      increase: "{name}: bittaga ko'paytirish",
      qtyLabel: "{name}: soni",
      unitPrice: "{price} / dona",
      total: "Tanlangan to'plam narxi",
      totalOnRequest: "Narxni menejer aniqlab beradi",
      updating: "Narx yangilanmoqda…",
      quoteError: "Narxni yangilab bo'lmadi. Birozdan keyin qayta urinib ko'ring.",
      installment: "{monthly}/oy — {months} oyga bo'lib to'lash",
      installmentNote: "Bo'lib to'lash shartlari Nasiya provayderi tasdig'iga bog'liq.",
      order: "To'plamga buyurtma berish",
      orderHeading: "Buyurtmani rasmiylashtirish",
      close: "Yopish",
      characteristics: "To'plam xususiyatlari",
      delivery: "Yetkazib berish",
      photo: "{name} — rasm",
      photos: "{name}: {n}-rasm",
      empty: "Kamida bitta buyum tanlang.",
      selected: "{count} ta buyum tanlandi",
      priceLabel: "To'plam narxi",
      viewSet: "To'plamni ko'rish",
    },
  },
  ru: {
    meta: {
      title: "Каталог мебели — комнаты, модули и комплекты",
      description:
        "Мебель для спальни, гостиной, детской и кухни: готовые комплекты, отдельные модули, рассрочка и проектирование по своим размерам.",
      node: "{name} — каталог мебели: цены, комплекты и рассрочка.",
      set: "{name}: соберите состав комплекта сами — цена пересчитывается сразу. Есть рассрочка.",
    },
    hero: {
      eyebrow: "Моя мебель",
      title: "Мебель для дома — по комнатам",
      subtitle:
        "Выберите готовый комплект и настройте его состав или спроектируйте мебель по своим размерам.",
      rooms: "Смотреть комнаты",
      design: "Спроектировать самому",
    },
    rooms: { title: "Комнаты", subtitle: "Комплекты и отдельные предметы для каждой комнаты." },
    categories: { title: "Модули", subtitle: "Найдите нужный предмет по типу." },
    popular: {
      title: "Популярные модели",
      subtitle: "Комплекты, которые выбирают чаще всего.",
      prev: "Предыдущие модели",
      next: "Следующие модели",
    },
    design: { eyebrow: "Спроектируйте сами" },
    crumbs: { home: "Главная", catalog: "Мебель" },
    productsCount: "Товаров: {count}",
    setsCount: "Комплектов: {count}",
    itemsCount: "Предметов: {count}",
    products: "Товары",
    nodeCollections: "Комплекты",
    emptyNode: "Товары в этом разделе скоро появятся. Если есть вопрос — напишите менеджеру.",
    emptyCatalog: "Каталог наполняется.",
    priceOnRequest: "Цену сообщит менеджер",
    perUnit: "/ {unit}",
    units: { pcs: "шт.", set: "компл.", m2: "м²", m: "м" },
    pagination: { label: "Страницы", prev: "Назад", next: "Вперёд", page: "Страница {page}" },
    set: {
      composition: "Состав комплекта",
      optional: "по желанию",
      decrease: "{name}: уменьшить на один",
      increase: "{name}: увеличить на один",
      qtyLabel: "{name}: количество",
      unitPrice: "{price} / шт.",
      total: "Цена выбранного комплекта",
      totalOnRequest: "Цену уточнит менеджер",
      updating: "Цена обновляется…",
      quoteError: "Не удалось обновить цену. Попробуйте чуть позже.",
      installment: "{monthly}/мес. — рассрочка на {months} мес.",
      installmentNote: "Условия рассрочки зависят от одобрения провайдера Nasiya.",
      order: "Заказать комплект",
      orderHeading: "Оформление заказа",
      close: "Закрыть",
      characteristics: "Характеристики комплекта",
      delivery: "Доставка",
      photo: "{name} — фото",
      photos: "{name}: фото {n}",
      empty: "Выберите хотя бы один предмет.",
      selected: "Выбрано предметов: {count}",
      priceLabel: "Цена комплекта",
      viewSet: "Смотреть комплект",
    },
  },
  en: {
    meta: {
      title: "Furniture catalog — rooms, modules and sets",
      description:
        "Furniture for the bedroom, living room, kids' room and kitchen: ready-made sets, separate modules, instalments and made-to-measure design.",
      node: "{name} — furniture catalog: prices, sets and instalments.",
      set: "{name}: choose what goes into the set — the price updates instantly. Instalments available.",
    },
    hero: {
      eyebrow: "My furniture",
      title: "Furniture for your home — room by room",
      subtitle:
        "Pick a ready-made set and adjust what goes into it, or design furniture to your own measurements.",
      rooms: "Browse rooms",
      design: "Design your own",
    },
    rooms: { title: "Rooms", subtitle: "Sets and separate pieces for every room." },
    categories: { title: "Modules", subtitle: "Find the piece you need by type." },
    popular: {
      title: "Popular models",
      subtitle: "The sets customers choose most often.",
      prev: "Previous models",
      next: "Next models",
    },
    design: { eyebrow: "Design your own" },
    crumbs: { home: "Home", catalog: "Furniture" },
    productsCount: "{count} products",
    setsCount: "{count} sets",
    itemsCount: "{count} pieces",
    products: "Products",
    nodeCollections: "Sets",
    emptyNode: "Products for this section are coming soon. Questions? Message our manager.",
    emptyCatalog: "The catalog is being filled.",
    priceOnRequest: "Price on request",
    perUnit: "/ {unit}",
    units: { pcs: "pc", set: "set", m2: "m²", m: "m" },
    pagination: { label: "Pages", prev: "Previous", next: "Next", page: "Page {page}" },
    set: {
      composition: "What's in the set",
      optional: "optional",
      decrease: "{name}: decrease by one",
      increase: "{name}: increase by one",
      qtyLabel: "{name}: quantity",
      unitPrice: "{price} / pc",
      total: "Price of the selected set",
      totalOnRequest: "Our manager will confirm the price",
      updating: "Updating the price…",
      quoteError: "Could not update the price. Please try again shortly.",
      installment: "{monthly}/mo — {months}-month instalments",
      installmentNote: "Instalment terms depend on approval by the Nasiya provider.",
      order: "Order this set",
      orderHeading: "Place your order",
      close: "Close",
      characteristics: "Set specifications",
      delivery: "Delivery",
      photo: "{name} — photo",
      photos: "{name}: photo {n}",
      empty: "Choose at least one piece.",
      selected: "{count} pieces selected",
      priceLabel: "Set price",
      viewSet: "View set",
    },
  },
  tr: {
    meta: {
      title: "Mobilya kataloğu — odalar, modüller ve takımlar",
      description:
        "Yatak odası, oturma odası, çocuk odası ve mutfak için mobilya: hazır takımlar, ayrı modüller, taksit ve ölçüye göre tasarım.",
      node: "{name} — mobilya kataloğu: fiyatlar, takımlar ve taksit.",
      set: "{name}: takımın içeriğini kendiniz seçin, fiyat anında güncellenir. Taksit imkânı var.",
    },
    hero: {
      eyebrow: "Mobilyam",
      title: "Eviniz için mobilya — oda oda",
      subtitle:
        "Hazır bir takım seçip içeriğini düzenleyin ya da mobilyayı kendi ölçülerinizle tasarlayın.",
      rooms: "Odaları gör",
      design: "Kendiniz tasarlayın",
    },
    rooms: { title: "Odalar", subtitle: "Her oda için takımlar ve tekil ürünler." },
    categories: { title: "Modüller", subtitle: "İhtiyacınız olan ürünü türüne göre bulun." },
    popular: {
      title: "Popüler modeller",
      subtitle: "Müşterilerin en çok seçtiği takımlar.",
      prev: "Önceki modeller",
      next: "Sonraki modeller",
    },
    design: { eyebrow: "Kendiniz tasarlayın" },
    crumbs: { home: "Ana sayfa", catalog: "Mobilya" },
    productsCount: "{count} ürün",
    setsCount: "{count} takım",
    itemsCount: "{count} parça",
    products: "Ürünler",
    nodeCollections: "Takımlar",
    emptyNode: "Bu bölüme yakında ürün eklenecek. Sorunuz varsa yöneticimize yazın.",
    emptyCatalog: "Katalog hazırlanıyor.",
    priceOnRequest: "Fiyatı yöneticimiz bildirir",
    perUnit: "/ {unit}",
    units: { pcs: "adet", set: "takım", m2: "m²", m: "m" },
    pagination: { label: "Sayfalar", prev: "Önceki", next: "Sonraki", page: "Sayfa {page}" },
    set: {
      composition: "Takım içeriği",
      optional: "isteğe bağlı",
      decrease: "{name}: bir azalt",
      increase: "{name}: bir artır",
      qtyLabel: "{name}: adet",
      unitPrice: "{price} / adet",
      total: "Seçilen takımın fiyatı",
      totalOnRequest: "Fiyatı yöneticimiz netleştirir",
      updating: "Fiyat güncelleniyor…",
      quoteError: "Fiyat güncellenemedi. Biraz sonra tekrar deneyin.",
      installment: "{monthly}/ay — {months} ay taksit",
      installmentNote: "Taksit koşulları Nasiya sağlayıcısının onayına bağlıdır.",
      order: "Takımı sipariş et",
      orderHeading: "Siparişi tamamlayın",
      close: "Kapat",
      characteristics: "Takım özellikleri",
      delivery: "Teslimat",
      photo: "{name} — fotoğraf",
      photos: "{name}: fotoğraf {n}",
      empty: "En az bir parça seçin.",
      selected: "{count} parça seçildi",
      priceLabel: "Takım fiyatı",
      viewSet: "Takımı gör",
    },
  },
  zh: {
    meta: {
      title: "家具目录 — 房间、模块和套装",
      description: "卧室、客厅、儿童房和厨房家具：成套家具、单件模块、分期付款以及按尺寸定制设计。",
      node: "{name} — 家具目录：价格、套装和分期付款。",
      set: "{name}：自行选择套装组成，价格即时更新。支持分期付款。",
    },
    hero: {
      eyebrow: "我的家具",
      title: "为您的家选家具 — 按房间挑选",
      subtitle: "选择成套家具并调整组成，或按自己的尺寸设计家具。",
      rooms: "按房间浏览",
      design: "自行设计",
    },
    rooms: { title: "房间", subtitle: "每个房间的套装和单件家具。" },
    categories: { title: "模块", subtitle: "按类型查找所需家具。" },
    popular: {
      title: "热门款式",
      subtitle: "客户最常选择的套装。",
      prev: "上一组款式",
      next: "下一组款式",
    },
    design: { eyebrow: "自行设计" },
    crumbs: { home: "首页", catalog: "家具" },
    productsCount: "{count} 件商品",
    setsCount: "{count} 个套装",
    itemsCount: "{count} 件家具",
    products: "商品",
    nodeCollections: "套装",
    emptyNode: "本栏目商品即将上架。如有疑问，请联系我们的经理。",
    emptyCatalog: "目录正在完善中。",
    priceOnRequest: "价格请咨询经理",
    perUnit: "/ {unit}",
    units: { pcs: "件", set: "套", m2: "平方米", m: "米" },
    pagination: { label: "页码", prev: "上一页", next: "下一页", page: "第 {page} 页" },
    set: {
      composition: "套装组成",
      optional: "可选",
      decrease: "{name}：减少一件",
      increase: "{name}：增加一件",
      qtyLabel: "{name}：数量",
      unitPrice: "{price} / 件",
      total: "所选套装价格",
      totalOnRequest: "价格由经理确认",
      updating: "正在更新价格…",
      quoteError: "无法更新价格，请稍后再试。",
      installment: "{monthly}/月 — 分 {months} 个月付款",
      installmentNote: "分期条件以 Nasiya 服务商审批为准。",
      order: "订购此套装",
      orderHeading: "提交订单",
      close: "关闭",
      characteristics: "套装参数",
      delivery: "配送",
      photo: "{name} — 图片",
      photos: "{name}：第 {n} 张图片",
      empty: "请至少选择一件。",
      selected: "已选 {count} 件",
      priceLabel: "套装价格",
      viewSet: "查看套装",
    },
  },
};

type BaseDictionary = Omit<FurnitureDictionary, "catalog">;

const FURNITURE: Record<Locale, BaseDictionary> = { uz, ru, en, tr, zh };

export function getFurnitureDictionary(locale: Locale): FurnitureDictionary {
  return { ...FURNITURE[locale], catalog: CATALOG[locale] };
}
