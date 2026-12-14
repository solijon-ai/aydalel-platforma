import { useState } from "react";
import { initials } from "../lib/labels";

/** Profil rasmi; rasm yo'q yoki havola eskirgan bo'lsa — ism bosh harflari. */
export function UserAvatar({
  name,
  url,
  className = "",
}: {
  name: string;
  url?: string | null;
  className?: string;
}) {
  // Qaysi havola ochilmagani eslab qolinadi: yangi rasm havolasi kelsa yana urinadi
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  if (url && url !== brokenUrl) {
    return (
      <img
        className={`avatar avatar-img ${className}`}
        src={url}
        alt=""
        onError={() => setBrokenUrl(url)}
      />
    );
  }
  return <span className={`avatar ${className}`}>{initials(name) || "?"}</span>;
}
