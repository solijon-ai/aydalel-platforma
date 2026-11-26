"use client";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/I18nProvider";

interface Pageable {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
}

/** Kartadagi ichki ro'yxat ostida: keyingi sahifa bo'lsa "Yana yuklash" (bo'lmasa hech narsa). */
export function LoadMoreRow({ list }: { list: Pageable }) {
  const { t } = useI18n();
  if (!list.hasNextPage) return null;
  return (
    <div className="border-t px-4 py-2 text-center">
      <Button
        variant="ghost"
        size="sm"
        loading={list.isFetchingNextPage}
        onClick={() => void list.fetchNextPage()}
      >
        {t("common.loadMore")}
      </Button>
    </div>
  );
}
