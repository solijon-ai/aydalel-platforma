"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { StepMarks } from "@/features/salesMethod";

export default function CallScoresPage() {
  return (
    <CrudPage
      resource="call-scores"
      title="nav.callScores"
      description="page.callScores.description"
      managePermission="sales_method.manage"
      wideForm
      filters={[
        { name: "membership_id", kind: "member" },
        { name: "from", param: "created_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "created_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "created_at", kind: "datetime" },
        { key: "membership_id", kind: "member" },
        { key: "score", kind: "int" },
        {
          key: "steps",
          render: (row) => <StepMarks steps={row.steps as Record<string, boolean> | null} />,
        },
        { key: "advice" },
        { key: "call_id", kind: "ref", ref: "calls" },
        { key: "source", kind: "enum", enumGroup: "insightSource" },
      ]}
      fields={[
        { name: "membership_id", kind: "member" },
        { name: "score", kind: "int", required: true, hint: "page.callScores.scoreHint" },
        {
          name: "steps",
          kind: "json",
          jsonEmpty: "object",
          hint: "page.callScores.stepsHint",
        },
        { name: "advice", kind: "textarea" },
      ]}
    />
  );
}
