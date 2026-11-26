import { NotFoundView } from "@/components/ErrorViews";

/**
 * 404 — sayt qobig'i ichida, tashrifchi tilida. Til URL'dan olinadi (`NotFoundView`): bu fayl
 * props olmaydi. Mahsulot topilmaganda ham, noma'lum manzilda ham (`[...rest]`) shu sahifa.
 */
export default function NotFound() {
  return <NotFoundView />;
}
