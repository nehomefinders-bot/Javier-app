"use client";

import { useEffect, useState } from "react";
import { TravelEstimateLabel } from "@/components/TravelEstimateLabel";
import type { TravelSource } from "@/lib/travel/types";

type Estimate = {
  minutes: number;
  source: TravelSource;
  assumed: boolean;
  label: string;
  title: string;
};

type Slot = {
  starts_at: string;
  ends_at: string;
  travel_minutes_before?: number;
  travel_minutes_after?: number;
  travel_assumed?: boolean;
  travel_source_before?: TravelSource;
  travel_source_after?: TravelSource;
};

async function postEstimate(body: object): Promise<Estimate | null> {
  const res = await fetch("/api/travel/estimate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  return res.json();
}

function timeHm(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** Drive time from the mileage home base (and optional previous job) to this address. */
export function AppointmentTravelHints({
  address,
  homeAddress,
  previousAddress,
}: {
  address: string;
  homeAddress?: string | null;
  previousAddress?: string | null;
}) {
  const [home, setHome] = useState<Estimate | null>(null);
  const [prev, setPrev] = useState<Estimate | null>(null);

  useEffect(() => {
    const to = address.trim();
    if (to.length < 5) {
      setHome(null);
      setPrev(null);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      void (async () => {
        if (homeAddress) {
          const r = await postEstimate({ to, from_home: true });
          if (!cancelled) setHome(r);
        } else {
          setHome(null);
        }
        if (previousAddress && previousAddress.trim()) {
          const r = await postEstimate({ from: previousAddress, to });
          if (!cancelled) setPrev(r);
        } else {
          setPrev(null);
        }
      })();
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [address, homeAddress, previousAddress]);

  if (!address.trim()) return null;
  if (!home && !prev) {
    if (!homeAddress) {
      return <p className="muted mt-small">Travel times are estimates. Add a home address in Mileage settings to see drive time from the studio.</p>;
    }
    return null;
  }
  return (
    <p className="muted mt-small">
      {home && (
        <TravelEstimateLabel minutes={home.minutes} source={home.source} assumed={home.assumed} prefix="From home:" />
      )}
      {home && prev && " · "}
      {prev && (
        <TravelEstimateLabel minutes={prev.minutes} source={prev.source} assumed={prev.assumed} prefix="From previous job:" />
      )}
    </p>
  );
}

/** Recommended times for the chosen date, labeled with travel estimates. */
export function AdminSlotPicker({
  date,
  address,
  durationMin,
  tz,
  disabled,
  onPick,
}: {
  date: string;
  address: string;
  durationMin: number;
  tz: string;
  disabled?: boolean;
  onPick: (startHm: string, endHm: string) => void;
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!date || disabled) {
      setSlots(null);
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({ date, minutes: String(Math.max(15, durationMin || 60)) });
    if (address.trim()) params.set("address", address.trim());
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/appointments/slots?${params}`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.error ?? "Could not load times");
          if (cancelled) return;
          setClosed(Boolean(body.closed));
          setSlots(body.slots ?? []);
          setError(null);
        } catch (e) {
          if (!cancelled) {
            setError((e as Error).message);
            setSlots(null);
          }
        }
      })();
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [date, address, durationMin, disabled]);

  if (disabled) return null;
  return (
    <div className="mt-small">
      <div className="muted">Recommended times (estimates include travel and the job buffer)</div>
      {error && <p className="muted">{error}</p>}
      {closed && <p className="muted">Closed this day.</p>}
      {slots && !closed && slots.length === 0 && <p className="muted">No recommended times left this day.</p>}
      {slots && slots.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginTop: "0.4rem" }}>
          {slots.slice(0, 16).map((s) => {
            const start = timeHm(s.starts_at, tz);
            const end = timeHm(s.ends_at, tz);
            const startHm = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(s.starts_at));
            const endHm = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(s.ends_at));
            const src = s.travel_source_before ?? (s.travel_assumed ? "default" : "osrm");
            return (
              <button
                key={s.starts_at}
                type="button"
                className="secondary"
                onClick={() => onPick(startHm, endHm)}
                title={s.travel_minutes_before != null ? `Estimated drive time before this slot; source: ${src}` : undefined}
              >
                {start}–{end}
                {s.travel_minutes_before != null && (
                  <>
                    {" "}
                    <TravelEstimateLabel minutes={s.travel_minutes_before} source={src} assumed={s.travel_assumed} />
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
