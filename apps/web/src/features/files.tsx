"use client";

/**
 * Yozuvda saqlangan fayl kalitlari (tashrif rasmi, qo'ng'iroq yozuvi) → vaqtli havola.
 * Havola backend'da ruxsat tekshiruvidan keyin beriladi (`GET /files-by-key`), 10 daqiqa amal
 * qiladi; shuning uchun so'rov faqat ko'rsatilganda yuboriladi va 5 daqiqa keshlanadi.
 */
import { useQuery } from "@tanstack/react-query";
import { Image as ImageIcon } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { ErrorState, Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";

/**
 * Kalit o'rniga to'liq https havola saqlangan bo'lsa (tashqi rasm — sayt ham shunday qabul qiladi),
 * u to'g'ridan-to'g'ri ishlatiladi. Boshqa sxemalar (http, javascript, data) — yo'q.
 */
export function externalFileUrl(fileKey: string | null | undefined): string | null {
  if (!fileKey || !/^https:\/\//i.test(fileKey)) return null;
  try {
    const url = new URL(fileKey);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function useFileLink(fileKey: string | null | undefined, enabled = true) {
  const external = externalFileUrl(fileKey);
  return useQuery({
    queryKey: ["files-by-key", fileKey],
    enabled: Boolean(fileKey) && enabled,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<{ url: string }> =>
      external
        ? { url: external }
        : unwrap(api.GET("/api/v1/files-by-key", { params: { query: { key: fileKey ?? "" } } })),
  });
}

function Photo({ fileKey, alt }: { fileKey: string; alt: string }) {
  const link = useFileLink(fileKey);
  if (link.isPending) return <Spinner />;
  if (link.isError) return <ErrorState error={link.error} />;
  return (
    <a href={link.data.url} target="_blank" rel="noopener noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element -- vaqtli imzolangan havola, optimallashtirilmaydi */}
      <img
        src={link.data.url}
        alt={alt}
        className="h-40 w-full rounded-md border object-cover"
        loading="lazy"
      />
    </a>
  );
}

/** Jadval katagida: "Rasmlar (n)" — bosilganda oynada ko'rsatiladi. */
export function PhotosButton({ keys }: { keys: string[] | null | undefined }) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const list = keys ?? [];
  if (list.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" type="button">
          <ImageIcon />
          {t("files.photos", { n: list.length })}
        </Button>
      </DialogTrigger>
      <DialogContent title={t("files.photosTitle")} closeLabel={t("common.close")} wide>
        {open ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {list.map((key, index) => (
              <Photo key={key} fileKey={key} alt={t("files.photoAlt", { n: index + 1 })} />
            ))}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Qo'ng'iroq yozuvi: brauzer pleyeri (havola ochilganda olinadi). */
export function AudioFile({ fileKey }: { fileKey: string | null | undefined }) {
  const { t } = useI18n();
  const link = useFileLink(fileKey);
  if (!fileKey) return <p className="text-sm text-muted-foreground">{t("files.noRecording")}</p>;
  if (link.isPending) return <Spinner />;
  if (link.isError) return <ErrorState error={link.error} />;
  return (
    <audio controls preload="none" src={link.data.url} className="w-full">
      <a href={link.data.url}>{t("files.download")}</a>
    </audio>
  );
}
