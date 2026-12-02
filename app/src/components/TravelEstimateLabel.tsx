import { formatTravelEstimate } from "@/lib/travel/format";
import type { TravelSource } from "@/lib/travel/types";

export function TravelEstimateLabel({
  minutes,
  source,
  assumed,
  prefix,
}: {
  minutes: number;
  source: TravelSource;
  assumed?: boolean;
  prefix?: string;
}) {
  const { label, title, isDefault } = formatTravelEstimate({ minutes, source, assumed });
  return (
    <span
      className={isDefault ? "tvl tvl-default" : "tvl"}
      title={title}
      style={{
        color: isDefault ? "#8a5a10" : "#0A5D73",
        borderBottom: "1px dotted currentColor",
        cursor: "help",
        fontSize: "0.92em",
      }}
    >
      {prefix ? `${prefix} ` : ""}
      {label}
    </span>
  );
}
