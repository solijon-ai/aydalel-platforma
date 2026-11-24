// Brauzerda sinash uchun imzolangan Telegram initData yaratadi (faqat lokal ishlab chiqish!).
// Imzo API tekshiradigan algoritm bilan bir xil: HMAC-SHA256("WebAppData", bot_token).
//
//   STAFF_BOT_TOKEN=123:abc TG_USER_ID=111 TG_NAME="Ali" pnpm dev:init-data
//
// Natijani apps/tma/.env.local ga VITE_DEV_INIT_DATA=... qilib yozing. 1 soat amal qiladi.
import { createHmac } from "node:crypto";

const token = process.env.STAFF_BOT_TOKEN;
const userId = process.env.TG_USER_ID;
if (!token || !userId) {
  console.error("STAFF_BOT_TOKEN va TG_USER_ID muhit o'zgaruvchilari kerak.");
  process.exit(1);
}

const fields = {
  auth_date: String(Math.floor(Date.now() / 1000)),
  query_id: "dev",
  user: JSON.stringify({
    id: Number(userId),
    first_name: process.env.TG_NAME || "Dev",
    language_code: process.env.TG_LANG || "uz",
  }),
};
const check = Object.keys(fields)
  .sort()
  .map((k) => `${k}=${fields[k]}`)
  .join("\n");
const secret = createHmac("sha256", "WebAppData").update(token).digest();
const hash = createHmac("sha256", secret).update(check).digest("hex");
const initData = new URLSearchParams({ ...fields, hash }).toString();
console.log(initData);
