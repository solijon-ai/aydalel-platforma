"use client";

import { ListOrdered } from "lucide-react";
import * as React from "react";
import { useResourceItem } from "@/api/hooks";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { localized } from "@/lib/utils";

function StagesSection({ pipelineId }: { pipelineId: string }) {
  const { t, lang } = useI18n();
  const pipeline = useResourceItem("pipelines", pipelineId);
  return (
    <div className="mt-8" id="stages">
      <CrudPage
        urlState={false}
        key={pipelineId}
        resource="pipeline-stages"
        title="settings.stages"
        description="settings.stagesDescription"
        managePermission="tenant.manage"
        defaultParams={{ pipeline_id: pipelineId, limit: 200 }}
        headerActions={
          pipeline.data ? (
            <span className="text-sm text-muted-foreground">
              {t("field.pipeline_id")}: <strong>{localized(pipeline.data.name, lang)}</strong>
            </span>
          ) : null
        }
        columns={[
          { key: "position", kind: "int", label: "field.sortOrder" },
          { key: "name", kind: "localized" },
          { key: "kind", kind: "enum", enumGroup: "stageKind" },
          { key: "milestone", kind: "enum", enumGroup: "milestone" },
          { key: "probability", kind: "int" },
          { key: "code", kind: "mono" },
        ]}
        fields={[
          { name: "code", kind: "text", required: true, createOnly: true },
          { name: "name", kind: "localized", required: true },
          {
            name: "kind",
            kind: "select",
            options: ENUMS.stageKind,
            enumGroup: "stageKind",
            required: true,
            hint: "settings.stageKindHint",
          },
          { name: "milestone", kind: "select", options: ENUMS.milestone, enumGroup: "milestone" },
          { name: "position", kind: "int", label: "field.sortOrder" },
          { name: "probability", kind: "int", hint: "settings.probabilityHint" },
        ]}
        prepare={(body, mode) => (mode === "create" ? { ...body, pipeline_id: pipelineId } : body)}
      />
    </div>
  );
}

export default function PipelinesPage() {
  const { t } = useI18n();
  const [selected, setSelected] = React.useState<string | null>(null);
  return (
    <>
      <CrudPage
        urlState={false}
        resource="pipelines"
        title="nav.pipelines"
        description="settings.pipelinesDescription"
        managePermission="tenant.manage"
        filters={[
          { name: "kind", kind: "select", options: ENUMS.pipelineKind, enumGroup: "pipelineKind" },
        ]}
        columns={[
          { key: "name", kind: "localized" },
          { key: "kind", kind: "enum", enumGroup: "pipelineKind" },
          { key: "is_default", kind: "bool" },
          { key: "position", kind: "int", label: "field.sortOrder" },
          { key: "code", kind: "mono" },
        ]}
        fields={[
          { name: "code", kind: "text", required: true, createOnly: true },
          { name: "name", kind: "localized", required: true },
          { name: "kind", kind: "select", options: ENUMS.pipelineKind, enumGroup: "pipelineKind" },
          { name: "is_default", kind: "bool" },
          { name: "position", kind: "int", label: "field.sortOrder" },
        ]}
        extraActions={(row) => (
          <Button
            variant={selected === row.id ? "secondary" : "ghost"}
            size="sm"
            onClick={() => {
              setSelected(String(row.id));
              window.setTimeout(
                () => document.getElementById("stages")?.scrollIntoView({ behavior: "smooth" }),
                50,
              );
            }}
          >
            <ListOrdered />
            {t("settings.stages")}
          </Button>
        )}
      />
      {selected ? <StagesSection pipelineId={selected} /> : null}
    </>
  );
}
