// Ikki tonli SVG ikonkalar (kutubxonasiz — bundle yengil bo'lsin): `line` — chiziq,
// `fill` — shu shaklning och to'ldirilgan qismi (faol holatda quyuqroq). 24×24 to'r, yumaloq burchaklar.
interface IconDef {
  line: string;
  fill?: string;
}

const CAL_BODY = "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z";
const BUBBLE =
  "M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4.5 3.6c-.3.3-.8 0-.8-.4V17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z";
const PHONE =
  "M5.2 3.5h3.2c.4 0 .8.3.9.7l1.1 3.7c.1.4 0 .8-.3 1L8.4 10.3a11.5 11.5 0 0 0 5.3 5.3l1.4-1.7c.3-.3.7-.4 1-.3l3.7 1.1c.4.1.7.5.7.9v3.2c0 .9-.8 1.7-1.7 1.7C10.4 20.5 3.5 13.6 3.5 5.2c0-.9.8-1.7 1.7-1.7z";
const PIN = "M12 21.3s-7-6.2-7-11.8a7 7 0 0 1 14 0c0 5.6-7 11.8-7 11.8z";
const SEAL =
  "M12 2.8l2.4 1.8 3-.2.9 2.8 2.5 1.7-1 2.8 1 2.9-2.5 1.6-.9 2.9-3-.2L12 21l-2.4-1.8-3 .2-.9-2.9-2.5-1.6 1-2.9-1-2.8 2.5-1.7.9-2.8 3 .2z";
const CIRCLE = "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z";

const ICONS = {
  today: {
    line: `${CAL_BODY}M8 3v3.5M16 3v3.5M4 10h16M9 14.8l2 2 4-4`,
    fill: "M6 5h12a2 2 0 0 1 2 2v3H4V7a2 2 0 0 1 2-2z",
  },
  deals: {
    line: "M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9 7V5.5c0-.8.7-1.5 1.5-1.5h3c.8 0 1.5.7 1.5 1.5V7M3 12.5h18M10.5 12.5v2h3v-2",
    fill: "M5 7h14a2 2 0 0 1 2 2v3.5H3V9a2 2 0 0 1 2-2z",
  },
  contacts: {
    line: "M9.5 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c1.8.8 3 2.6 3 4.6",
    fill: "M9.5 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6z",
  },
  inbox: { line: `${BUBBLE}M8 9h8M8 12.5h5`, fill: BUBBLE },
  chat: { line: `${BUBBLE}M8 9h8M8 12.5h5`, fill: BUBBLE },
  more: {
    line: "M5.5 4h3A1.5 1.5 0 0 1 10 5.5v3A1.5 1.5 0 0 1 8.5 10h-3A1.5 1.5 0 0 1 4 8.5v-3A1.5 1.5 0 0 1 5.5 4zM15.5 4h3A1.5 1.5 0 0 1 20 5.5v3a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 14 8.5v-3A1.5 1.5 0 0 1 15.5 4zM5.5 14h3a1.5 1.5 0 0 1 1.5 1.5v3A1.5 1.5 0 0 1 8.5 20h-3A1.5 1.5 0 0 1 4 18.5v-3A1.5 1.5 0 0 1 5.5 14zM15.5 14h3a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-3a1.5 1.5 0 0 1-1.5-1.5v-3a1.5 1.5 0 0 1 1.5-1.5z",
    fill: "M5.5 4h3A1.5 1.5 0 0 1 10 5.5v3A1.5 1.5 0 0 1 8.5 10h-3A1.5 1.5 0 0 1 4 8.5v-3A1.5 1.5 0 0 1 5.5 4zM15.5 14h3a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-3a1.5 1.5 0 0 1-1.5-1.5v-3a1.5 1.5 0 0 1 1.5-1.5z",
  },
  phone: { line: PHONE, fill: PHONE },
  plus: { line: "M12 5v14M5 12h14" },
  pin: { line: `${PIN}M12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z`, fill: PIN },
  calc: {
    line: "M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 6.5h7v3h-7zM9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01",
    fill: "M8.5 6.5h7v3h-7z",
  },
  check: { line: "M5 12.5l4.5 4.5L19 7.5" },
  clock: { line: `${CIRCLE}M12 7.5V12l3 2`, fill: CIRCLE },
  lock: {
    line: "M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3M12 15v2",
    fill: "M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z",
  },
  doc: {
    line: "M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5M9 13h6M9 17h4",
    fill: "M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
  },
  box: {
    line: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
    fill: "M4 7.5l8 4.5 8-4.5L12 3z",
  },
  bell: {
    line: "M6 10a6 6 0 0 1 12 0v3.5l1.6 2.7c.3.5-.1 1.1-.6 1.1H5c-.6 0-.9-.6-.6-1.1L6 13.5zM10 20a2 2 0 0 0 4 0",
    fill: "M6 10a6 6 0 0 1 12 0v3.5l1.6 2.7c.3.5-.1 1.1-.6 1.1H5c-.6 0-.9-.6-.6-1.1L6 13.5z",
  },
  chart: {
    line: "M5.5 12.5h2a1 1 0 0 1 1 1V20h-4v-6.5a1 1 0 0 1 1-1zM11 8h2a1 1 0 0 1 1 1v11h-4V9a1 1 0 0 1 1-1zM16.5 4h2a1 1 0 0 1 1 1v15h-4V5a1 1 0 0 1 1-1zM3 20h18",
    fill: "M16.5 4h2a1 1 0 0 1 1 1v15h-4V5a1 1 0 0 1 1-1z",
  },
  globe: {
    line: `${CIRCLE}M3 12h18M12 3c2.5 2.5 3.5 6 3.5 9s-1 6.5-3.5 9M12 3C9.5 5.5 8.5 9 8.5 12s1 6.5 3.5 9`,
    fill: CIRCLE,
  },
  swap: { line: "M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" },
  tag: {
    line: "M3.5 12.4V5A1.5 1.5 0 0 1 5 3.5h7.4c.4 0 .8.2 1 .4l7.2 7.2c.6.6.6 1.5 0 2.1l-7.5 7.5c-.6.6-1.5.6-2.1 0l-7.1-7.2c-.3-.3-.4-.6-.4-1.1zM8 8h.01",
    fill: "M3.5 12.4V5A1.5 1.5 0 0 1 5 3.5h7.4c.4 0 .8.2 1 .4l7.2 7.2c.6.6.6 1.5 0 2.1l-7.5 7.5c-.6.6-1.5.6-2.1 0l-7.1-7.2c-.3-.3-.4-.6-.4-1.1z",
  },
  seal: { line: `${SEAL}M8.8 12l2.2 2.2 4.2-4.4`, fill: SEAL },
  refresh: {
    line: "M19.5 12a7.5 7.5 0 0 1-13.4 4.6M4.5 12a7.5 7.5 0 0 1 13.4-4.6M18.5 3.5v4h-4M5.5 20.5v-4h4",
  },
  camera: {
    line: "M4.5 7.5h2.8l1.5-2.2c.2-.2.4-.3.7-.3h5c.3 0 .5.1.7.3l1.5 2.2h2.8A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V9a1.5 1.5 0 0 1 1.5-1.5zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7z",
    fill: "M4.5 7.5h2.8l1.5-2.2c.2-.2.4-.3.7-.3h5c.3 0 .5.1.7.3l1.5 2.2h2.8A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V9a1.5 1.5 0 0 1 1.5-1.5z",
  },
  help: {
    line: `${CIRCLE}M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.7.4-1.2.9-1.2 1.8M12 16.8h.01`,
    fill: CIRCLE,
  },
  edit: {
    line: "M4 20l.9-4.2L15.4 5.3a1.6 1.6 0 0 1 2.3 0l1 1a1.6 1.6 0 0 1 0 2.3L8.2 19.1zM13.8 6.9l3.3 3.3",
    fill: "M4 20l.9-4.2L15.4 5.3a1.6 1.6 0 0 1 2.3 0l1 1a1.6 1.6 0 0 1 0 2.3L8.2 19.1z",
  },
  image: {
    line: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 16l4.5-4.5 3.5 3.5 3-3 7 6.5M9 9h.01",
    fill: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
  },
  user: {
    line: "M12 11.5a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4.5 20.5c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5",
    fill: "M12 11.5a4 4 0 1 0 0-8a4 4 0 0 0 0 8z",
  },
  shield: {
    line: "M12 3l7 2.8v5.4c0 4.4-3 8.1-7 9.8-4-1.7-7-5.4-7-9.8V5.8zM9 12l2 2 4-4",
    fill: "M12 3l7 2.8v5.4c0 4.4-3 8.1-7 9.8-4-1.7-7-5.4-7-9.8V5.8z",
  },
  target: {
    line: `${CIRCLE}M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9zM12 11v2`,
    fill: "M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9z",
  },
  search: { line: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM16.2 16.2L20.5 20.5" },
  chevron: { line: "M9.5 5.5L16 12l-6.5 6.5" },
  send: {
    line: "M4.5 11.2L19.3 4.3c.6-.3 1.2.3.9.9L13.3 20c-.3.6-1.2.6-1.4-.1l-1.6-5.6a1 1 0 0 0-.6-.6L4.6 12.6c-.7-.2-.7-1.1-.1-1.4zM10.3 13.7l4.4-4.4",
    fill: "M4.5 11.2L19.3 4.3c.6-.3 1.2.3.9.9L13.3 20c-.3.6-1.2.6-1.4-.1l-1.6-5.6a1 1 0 0 0-.6-.6L4.6 12.6c-.7-.2-.7-1.1-.1-1.4z",
  },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

/** `active` — faol holat (masalan, tanlangan tab): to'ldirilgan qism quyuqroq, chiziq qalinroq. */
export function Icon({
  name,
  size = 22,
  active = false,
}: {
  name: IconName;
  size?: number;
  active?: boolean;
}) {
  const icon: IconDef = ICONS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="icon"
    >
      {icon.fill && (
        <path d={icon.fill} fill="currentColor" fillOpacity={active ? 0.32 : 0.16} stroke="none" />
      )}
      <path d={icon.line} />
    </svg>
  );
}

export type TileColor = "blue" | "green" | "orange" | "purple" | "pink" | "teal" | "red" | "gray";

/** Rangli plitka ichida oq ikon — menyu va ro'yxatlarda bo'limni ko'zdan tez topish uchun. */
export function Tile({ icon, color }: { icon: IconName; color: TileColor }) {
  return (
    <span className={`icon-tile tile-${color}`}>
      <Icon name={icon} size={19} />
    </span>
  );
}
