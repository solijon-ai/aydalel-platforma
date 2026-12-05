import type { Metadata } from "next";

import {
  NodeView,
  nodeMetadata,
  type NodeRouteProps,
} from "@/components/furniture/catalog/NodeView";

export const revalidate = 300;

export function generateMetadata(props: NodeRouteProps): Promise<Metadata> {
  return nodeMetadata("room", props);
}

/** Xona sahifasi (yotoqxona, mehmonxona...): to'plamlar va mahsulotlar. */
export default function RoomPage(props: NodeRouteProps) {
  return <NodeView kind="room" props={props} />;
}
