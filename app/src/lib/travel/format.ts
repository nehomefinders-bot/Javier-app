import { SOURCE_LABEL, type TravelSource } from "./types";

/** Shared copy for labels, tooltips, and API responses. Safe to import in the browser. */
export function formatTravelEstimate(r: {
  minutes: number;
  source: TravelSource;
  assumed?: boolean;
}): { label: string; title: string; isDefault: boolean } {
  const isDefault = r.source === "default" || Boolean(r.assumed && r.source !== "same_address");
  if (r.source === "same_address") {
    return {
      label: "~0 min est.",
      title: "Estimated drive time; source: same address (no drive).",
      isDefault: false,
    };
  }
  const label = isDefault ? `~${r.minutes} min est. (default)` : `~${r.minutes} min est.`;
  const title = isDefault
    ? `Estimated drive time; source: default. No mapped route was available, so the default travel time from Scheduling settings is used.`
    : `Estimated drive time; source: ${SOURCE_LABEL[r.source]}.`;
  return { label, title, isDefault };
}

export function travelTooltip(source: TravelSource, assumed?: boolean) {
  return formatTravelEstimate({ minutes: 0, source, assumed }).title;
}
