"use client";

import dynamic from "next/dynamic";
import type { LiveMapData } from "@/lib/map/types";

const LiveMap = dynamic(() => import("./LiveMap"), {
  ssr: false,
  loading: () => <div className="lm-loading">Loading the live map…</div>,
});

export function LiveMapLoader({ initial }: { initial: LiveMapData }) {
  return <LiveMap initial={initial} />;
}
