"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useParams } from "next/navigation";
import * as React from "react";
import { getResource, updateResource } from "@/api/client";
import type { FurnitureCollection, PatchOf } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { BoolText, LocalizedText } from "@/components/data/display";
import { FormDialog } from "@/components/data/Form";
import { RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { ErrorState, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import {
  CharacteristicsEditor,
  COLLECTION_FIELDS,
  CollectionItemsCard,
  CollectionQuoteCard,
  emptyLocalizedToObject,
  PhotoListEditor,
} from "@/features/furnitureCatalog";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

const RESOURCE = "furniture-collections";

/**
 * To'plam (garnitur): asosiy maydonlar, rasmlar, xususiyatlar, tarkib (miqdor chegaralari) va
 * standart tarkib narxi (serverdan — saytdagi bilan bir xil).
 */
export default function FurnitureCollectionPage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const canManage = can("furniture.manage");
  const [editing, setEditing] = React.useState(false);
  const itemKey = [RESOURCE, "item", id] as const;
  const query = useQuery({
    queryKey: itemKey,
    queryFn: () => getResource(RESOURCE, id),
    enabled: Boolean(id),
  });
  const patch = async (body: PatchOf<typeof RESOURCE>) => {
    const saved: FurnitureCollection = await updateResource(RESOURCE, id, body);
    qc.setQueryData(itemKey, saved);
    void qc.invalidateQueries({ queryKey: [RESOURCE], exact: false, refetchType: "inactive" });
    return saved;
  };

  if (query.isPending) return <Spinner />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const c = query.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        back={{ href: "/furniture/collections", label: t("nav.furnitureCollections") }}
        title={localized(c.name, lang, c.code ?? "")}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">{c.code}</span>
            {c.is_popular ? <Badge tone="amber">{t("field.is_popular")}</Badge> : null}
            {c.is_public ? null : (
              <Badge>
                {t("field.is_public")}: {t("common.no")}
              </Badge>
            )}
          </span>
        }
        actions={
          canManage ? (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil />
              {t("common.edit")}
            </Button>
          ) : null
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t("common.details")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DescList
              items={[
                {
                  label: t("field.room_id"),
                  value: <RefName resource="furniture-nodes" id={c.room_id} />,
                },
                { label: t("field.description"), value: <LocalizedText value={c.description} /> },
                {
                  label: t("field.delivery_note"),
                  value: <LocalizedText value={c.delivery_note} />,
                },
                { label: t("field.is_public"), value: <BoolText value={c.is_public} /> },
                { label: t("field.active"), value: <BoolText value={c.active} /> },
                { label: t("field.sortOrder"), value: c.position ?? 0 },
              ]}
            />
          </CardContent>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t("page.furnitureCollection.photos")}</CardTitle>
          </CardHeader>
          <CardContent>
            <PhotoListEditor
              keys={c.photo_keys ?? []}
              canManage={canManage}
              onChange={(photo_keys) => patch({ photo_keys })}
            />
          </CardContent>
        </Card>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <CollectionItemsCard collectionId={id} canManage={canManage} />
        </div>
        <CollectionQuoteCard collectionId={id} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("page.furnitureCollection.characteristics")}</CardTitle>
        </CardHeader>
        <CardContent>
          <CharacteristicsEditor
            key={JSON.stringify(c.characteristics ?? [])}
            value={c.characteristics ?? []}
            canManage={canManage}
            onSave={(characteristics) => patch({ characteristics })}
          />
        </CardContent>
      </Card>

      {editing ? (
        <FormDialog
          open={editing}
          onOpenChange={setEditing}
          title={t("common.edit")}
          wide
          fields={COLLECTION_FIELDS}
          source={c}
          mode="patch"
          onSubmit={async (body) => {
            const cleaned = emptyLocalizedToObject(body, ["description", "delivery_note"]);
            if (Object.keys(cleaned).length > 0) await patch(cleaned as PatchOf<typeof RESOURCE>);
            toast.success(t("common.saved"));
            setEditing(false);
          }}
        />
      ) : null}
    </div>
  );
}
