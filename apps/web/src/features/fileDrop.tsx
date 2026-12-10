"use client";

/**
 * Fayl tanlash maydoni: o'z tugmamiz ("Fayl tanlash") + sudrab tashlash zonasi. Brauzerning
 * tizim tilidagi tugmasi ("Выберите файл") ko'rinmaydi — matnlar panel tilida.
 */
import { FileSpreadsheet, Upload } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";

function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(Math.round((bytes / (1024 * 1024)) * 10) / 10).toString()} MB`;
}

/** `accept` (".xlsx,.csv") bo'yicha tekshiruv — sudrab tashlangan fayl uchun ham. */
function accepted(file: File, accept: string): boolean {
  const exts = accept
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  return exts.length === 0 || exts.some((ext) => file.name.toLowerCase().endsWith(ext));
}

export function FileDrop({
  id,
  accept,
  file,
  onChange,
  describedBy,
}: {
  id: string;
  accept: string;
  file: File | null;
  onChange: (file: File | null) => void;
  describedBy?: string;
}) {
  const { t } = useI18n();
  const input = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);

  function pick(list: FileList | null | undefined) {
    const next = list?.[0];
    if (next && accepted(next, accept)) onChange(next);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        pick(e.dataTransfer.files);
      }}
      className={cn(
        "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5 text-center text-sm transition-colors",
        over ? "border-primary bg-primary/5" : "border-input",
      )}
    >
      {/* Asl input yashirin: tugma va label orqali ochiladi (klaviatura bilan ham) */}
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-describedby={describedBy}
        onChange={(e) => {
          pick(e.target.files);
          e.target.value = "";
        }}
      />
      {file ? (
        <p className="flex items-center gap-2 font-medium">
          <FileSpreadsheet className="size-4 text-primary" aria-hidden />
          <span className="break-all">{file.name}</span>
          <span className="text-xs font-normal text-muted-foreground">{sizeText(file.size)}</span>
        </p>
      ) : (
        <p className="text-muted-foreground">{t("import.noFileChosen")}</p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-controls={id}
        onClick={() => input.current?.click()}
      >
        <Upload />
        {file ? t("import.changeFile") : t("import.pickFile")}
      </Button>
      <p className="text-xs text-muted-foreground">{t("import.dropHere")}</p>
    </div>
  );
}
