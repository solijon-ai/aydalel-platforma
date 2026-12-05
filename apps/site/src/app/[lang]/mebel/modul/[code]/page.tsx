import type { Metadata } from "next";

import {
  NodeView,
  nodeMetadata,
  type NodeRouteProps,
} from "@/components/furniture/catalog/NodeView";

export const revalidate = 300;

export function generateMetadata(props: NodeRouteProps): Promise<Metadata> {
  return nodeMetadata("category", props);
}

/** Modul (kategoriya) sahifasi: karavotlar, tumbalar... — mahsulotlar va mos to'plamlar. */
export default function CategoryPage(props: NodeRouteProps) {
  return <NodeView kind="category" props={props} />;
}
