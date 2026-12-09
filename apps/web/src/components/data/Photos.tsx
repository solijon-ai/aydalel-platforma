"use client";

/**
 * Rasmlar: kalit bo'yicha kichik rasm, ommaviy rasm yuklash (`POST /files`, purpose
 * `product_photo`, `public=true`; server ruxsatni `catalog.manage` bo'yicha tekshiradi) va forma
 * maydoni (`kind: "photos"`) — tanlangan rasmlar darhol yuklanadi, formada kalitlari saqlanadi.
 */
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from "lucide-react";
import * as React from "react";
import { request } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { InlineError } from "@/components/ui/states";
import { useFileLink } from "@/features/files";
import { useI18n } from "@/i18n/I18nProvider";

/** Kalit bo'yicha kichik rasm (vaqtli havola, keshlangan). */
export function KeyThumb({
  fileKey,
  className,
}: {
  fileKey: string | null | undefined;
  className?: string;
}) {
  const link = useFileLink(fileKey);
  const box = className ?? "size-16";
  if (!fileKey) return <div className={`${box} rounded-md border bg-muted`} aria-hidden />;
  if (link.isPending) return <div className={`${box} animate-pulse rounded-md border bg-muted`} />;
  if (link.isError) return <div className={`${box} rounded-md border bg-muted`} aria-hidden />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- vaqtli imzolangan havola, optimallashtirilmaydi
    <img
      src={link.data.url}
      alt=""
      className={`${box} rounded-md border object-cover`}
      loading="lazy"
    />
  );
}

/** Ommaviy rasm yuklash tugmasi: tanlangan fayllar ketma-ket yuklanadi, kalitlari qaytadi. */
export function PublicPhotoUpload({
  onUploaded,
  multiple = false,
  label,
}: {
  onUploaded: (keys: string[]) => Promise<unknown> | void;
  multiple?: boolean;
  label: string;
}) {
  const { t } = useI18n();
  const { can } = useAuth();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const keys: string[] = [];
      for (const file of files) {
        const form = new FormData();
        form.set("purpose", "product_photo");
        form.set("public", "true");
        form.set("file", file);
        const saved = await request<{ key: string }>("POST", "/files", { form });
        keys.push(saved.key);
      }
      await onUploaded(keys);
    },
  });
  if (!can("catalog.manage")) {
    return (
      <p className="text-xs text-muted-foreground">{t("page.furnitureNode.uploadForbidden")}</p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) upload.mutate(files);
        }}
      />
      <Button
        type="button"
        variant="outline"
        loading={upload.isPending}
        onClick={() => inputRef.current?.click()}
      >
        <ImagePlus />
        {label}
      </Button>
      <InlineError error={upload.error} />
    </div>
  );
}

/** Forma maydoni: rasmlar ro'yxati (birinchisi — asosiy, saytdagi kartada). */
export function PhotosInput({
  id,
  value,
  onChange,
  max = 20,
}: {
  id: string;
  value: readonly string[];
  onChange: (keys: string[]) => void;
  max?: number;
}) {
  const { t } = useI18n();
  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= value.length) return;
    const next = [...value];
    [next[index], next[target]] = [next[target] as string, next[index] as string];
    onChange(next);
  };
  return (
    <div id={id} className="flex flex-col gap-3">
      {value.length ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {value.map((key, index) => (
            <li key={key} className="flex flex-col gap-1">
              <KeyThumb fileKey={key} className="aspect-square h-auto w-full" />
              <div className="flex justify-between">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={index === 0}
                  aria-label={t("page.furnitureCollection.moveLeft")}
                  onClick={() => move(index, -1)}
                >
                  <ArrowLeft />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t("page.furnitureCollection.removePhoto")}
                  onClick={() => onChange(value.filter((k) => k !== key))}
                >
                  <Trash2 />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={index === value.length - 1}
                  aria-label={t("page.furnitureCollection.moveRight")}
                  onClick={() => move(index, 1)}
                >
                  <ArrowRight />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {value.length < max ? (
        <PublicPhotoUpload
          multiple
          label={t("page.furnitureCollection.addPhoto")}
          onUploaded={(added) => onChange([...value, ...added].slice(0, max))}
        />
      ) : null}
    </div>
  );
}
