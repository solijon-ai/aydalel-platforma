"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useParams } from "next/navigation";
import * as React from "react";
import { getResource, updateResource } from "@/api/client";
import type { FurnitureNode, PatchOf } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { BoolText, EnumBadge, LocalizedText } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import {
  emptyLocalizedToObject,
  KeyThumb,
  NodeProductsCard,
  PublicPhotoUpload,
} from "@/features/furnitureCatalog";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

const RESOURCE = "furniture-nodes";

const EDIT_FIELDS: FormField[] = [
  { name: "code", kind: "text", required: true, hint: "page.furnitureNodes.codeHint" },
  { name: "name", kind: "localized", required: true },
  { name: "description", kind: "localized" },
  { name: "active", kind: "bool" },
  { name: "position", kind: "int", label: "field.sortOrder" },
];

/** Xona yoki modul: saytdagi karta rasmi va bog'langan katalog mahsulotlari. */
export default function FurnitureNodePage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const canManage = can("furniture.manage");
  const [editing, setEditing] = React.useState(false);
  const [imageError, setImageError] = React.useState<unknown>(null);
  const itemKey = [RESOURCE, "item", id] as const;
  const query = useQuery({
    queryKey: itemKey,
    queryFn: () => getResource(RESOURCE, id),
    enabled: Boolean(id),
  });
  const patch = async (body: PatchOf<typeof RESOURCE>) => {
    const saved: FurnitureNode = await updateResource(RESOURCE, id, body);
    qc.setQueryData(itemKey, saved);
    void qc.invalidateQueries({ queryKey: [RESOURCE], exact: false, refetchType: "inactive" });
    return saved;
  };
  const setImage = async (key: string | null) => {
    setImageError(null);
    try {
      await patch({ image_key: key });
      toast.success(t("common.saved"));
    } catch (error) {
      setImageError(error);
    }
  };

  if (query.isPending) return <Spinner />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const node = query.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        back={{ href: "/furniture/nodes", label: t("nav.furnitureNodes") }}
        title={localized(node.name, lang, node.code ?? "")}
        description={<EnumBadge group="furnitureNodeKind" value={node.kind} />}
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
                { label: t("field.code"), value: <span className="font-mono">{node.code}</span> },
                {
                  label: t("field.description"),
                  value: <LocalizedText value={node.description} />,
                },
                { label: t("field.sortOrder"), value: node.position ?? 0 },
                { label: t("field.active"), value: <BoolText value={node.active} /> },
              ]}
            />
          </CardContent>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t("page.furnitureNode.image")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t("page.furnitureNode.imageHint")}</p>
            {node.image_key ? (
              <KeyThumb fileKey={node.image_key} className="h-48 w-full max-w-md" />
            ) : (
              <p className="text-sm text-muted-foreground">{t("page.furnitureNode.noImage")}</p>
            )}
            <InlineError error={imageError} />
            {canManage ? (
              <div className="flex flex-wrap items-start gap-2">
                <PublicPhotoUpload
                  label={t("page.furnitureNode.upload")}
                  onUploaded={(keys) => (keys[0] ? setImage(keys[0]) : undefined)}
                />
                {node.image_key ? (
                  <Button variant="ghost" onClick={() => void setImage(null)}>
                    <Trash2 />
                    {t("page.furnitureNode.removeImage")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
      <NodeProductsCard nodeId={id} canManage={canManage} />

      {editing ? (
        <FormDialog
          open={editing}
          onOpenChange={setEditing}
          title={t("common.edit")}
          fields={EDIT_FIELDS}
          source={node}
          mode="patch"
          onSubmit={async (body) => {
            const cleaned = emptyLocalizedToObject(body, ["description"]);
            if (Object.keys(cleaned).length > 0) await patch(cleaned as PatchOf<typeof RESOURCE>);
            toast.success(t("common.saved"));
            setEditing(false);
          }}
        />
      ) : null}
    </div>
  );
}
