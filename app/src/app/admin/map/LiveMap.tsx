"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type Map as MLMap, type Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LiveMapData, MapStop } from "@/lib/map/types";

const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const SAT_KEY = "jr-live-map-base";
const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_ATTR = "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community";

/** Layer groups in the OpenFreeMap "liberty" style, used to switch Map / Satellite by visibility only. */
type LayerKind = "ground" | "road" | "building" | "label";
function layerKind(l: { id: string; type: string; "source-layer"?: string }): LayerKind | null {
  if (l.id.startsWith("lm-")) return null;
  const sl = l["source-layer"] ?? "";
  if (l.type === "fill-extrusion" || sl === "building") return "building";
  if (l.type === "symbol") return "label";
  if (sl === "transportation" || l.id.startsWith("aeroway_runway") || l.id.startsWith("aeroway_taxiway")) return "road";
  return "ground";
}

const COLORS = { you: "#2f6fd6", next: "#d9531e", upcoming: "#0d1b36", completed: "#6b7280", gold: "#c9a24a" };

function esc(s: string | null | undefined) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function webglOk() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function stopColor(s: MapStop) {
  return s.state === "next" ? COLORS.next : s.state === "completed" ? COLORS.completed : COLORS.upcoming;
}

function popupHtml(s: MapStop) {
  const dest = s.lat != null ? `${s.lat},${s.lng}` : s.address;
  const label = s.state === "next" ? "Next shoot" : s.state === "completed" ? "Completed" : "Upcoming stop";
  return `<div class="lm-pop">
    <div class="lm-pop-top"><span class="lm-pop-state lm-${s.state}">${label} · Stop ${s.n}</span>${s.is_demo ? '<span class="lm-demo">DEMO</span>' : ""}</div>
    <strong>${esc(s.title)}</strong>
    ${s.client ? `<div>${esc(s.client)}</div>` : ""}
    <div>${esc(s.service ?? "")}${s.service ? " · " : ""}${esc(s.when)} ET</div>
    <div class="lm-pop-addr">${esc(s.address)}</div>
    <a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}" target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>
  </div>`;
}

export default function LiveMap({ initial }: { initial: LiveMapData }) {
  const [data, setData] = useState<LiveMapData>(initial);
  const [mode3d, setMode3d] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [satellite, setSatellite] = useState(false);
  const [ready, setReady] = useState(false);
  const layerKindsRef = useRef<{ id: string; kind: LayerKind }[]>([]);
  const labelPaintRef = useRef<Record<string, { color: unknown; halo: unknown; haloWidth: unknown }>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const watchRef = useRef<number | null>(null);
  const lastSentRef = useRef(0);
  const fittedRef = useRef(false);

  const next = useMemo(() => data.stops.find((s) => s.id === data.next_id) ?? null, [data]);
  const nextDayStops = useMemo(() => {
    if (!next) return [];
    return data.stops.filter((s) => s.day === next.day || (next.day === "Today" && s.day === "Today"));
  }, [data, next]);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/map/data", { cache: "no-store" });
      if (r.ok) setData((await r.json()) as LiveMapData);
    } catch {
      /* keep last data */
    }
  }, []);

  // ---- map init (client only) ----
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (!webglOk()) {
      setMapError("This browser can't show the 3D map (WebGL is unavailable). The stop list still works.");
      return;
    }
    let map: MLMap;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: STYLE,
        center: [initial.position.lng, initial.position.lat],
        zoom: 12.2,
        pitch: 55,
        bearing: -18,
        maxPitch: 75,
        attributionControl: { compact: true },
      });
    } catch {
      setMapError("The map couldn't start in this browser. The stop list still works.");
      return;
    }
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), "top-right");
    map.addControl(new maplibregl.FullscreenControl(), "top-right");
    map.on("error", (e) => {
      // Tile hiccups shouldn't break the page; only report a style that never loads.
      if (!map.isStyleLoaded() && /style/i.test(String(e?.error?.message ?? ""))) {
        setMapError("Map tiles couldn't load. Check the connection and reload.");
      }
    });
    map.on("load", () => {
      // Satellite imagery (Esri World Imagery, no key) sits under everything and is shown on demand.
      try {
        const first = map.getStyle().layers?.[0]?.id;
        map.addSource("lm-satellite", {
          type: "raster",
          tiles: [ESRI_IMAGERY],
          tileSize: 256,
          maxzoom: 19,
          attribution: ESRI_ATTR,
        });
        map.addLayer({ id: "lm-satellite", type: "raster", source: "lm-satellite", layout: { visibility: "none" } }, first);
        layerKindsRef.current = (map.getStyle().layers ?? [])
          .map((l) => ({ id: l.id, kind: layerKind(l as { id: string; type: string }) }))
          .filter((x): x is { id: string; kind: LayerKind } => x.kind !== null);
        const safeGet = (id: string, prop: string) => {
          try {
            return map.getPaintProperty(id, prop);
          } catch {
            return undefined;
          }
        };
        for (const { id, kind } of layerKindsRef.current) {
          if (kind !== "label") continue;
          labelPaintRef.current[id] = {
            color: safeGet(id, "text-color"),
            halo: safeGet(id, "text-halo-color"),
            haloWidth: safeGet(id, "text-halo-width"),
          };
        }
      } catch {
        /* satellite is optional */
      }
      // 3D buildings
      try {
        const layers = map.getStyle().layers ?? [];
        const labelLayer = layers.find((l) => l.type === "symbol" && (l.layout as { "text-field"?: unknown })?.["text-field"]);
        const existing3d = layers.find((l) => l.type === "fill-extrusion");
        if (existing3d) {
          map.setLayerZoomRange(existing3d.id, 12, 24);
        } else if (map.getSource("openmaptiles")) {
          for (const l of layers) if (l.id === "building") map.setLayoutProperty(l.id, "visibility", "none");
          map.addLayer(
            {
              id: "building-3d",
              source: "openmaptiles",
              "source-layer": "building",
              type: "fill-extrusion",
              minzoom: 12,
              paint: {
                "fill-extrusion-color": "#d9d2c5",
                "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
                "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
                "fill-extrusion-opacity": 0.85,
              },
            },
            labelLayer?.id,
          );
        }
      } catch {
        /* buildings are decorative */
      }
      map.addSource("lm-route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("lm-day", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "lm-route-casing",
        type: "line",
        source: "lm-route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.9 },
      });
      map.addLayer({
        id: "lm-route",
        type: "line",
        source: "lm-route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": COLORS.next, "line-width": 5 },
      });
      map.addLayer({
        id: "lm-day-casing",
        type: "line",
        source: "lm-day",
        layout: { "line-cap": "round", "line-join": "round", visibility: "none" },
        paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.85 },
      });
      map.addLayer({
        id: "lm-day",
        type: "line",
        source: "lm-day",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": COLORS.upcoming, "line-width": 3, "line-dasharray": [1.2, 1.8], "line-opacity": 0.8 },
      });
      setReady(true);
    });
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Remember the Map / Satellite choice.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(SAT_KEY) === "satellite") setSatellite(true);
    } catch {
      /* storage unavailable */
    }
  }, []);

  // Switch base map by layer visibility only, so stops, routes, markers and the camera stay put.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const vis = (id: string, on: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    };
    vis("lm-satellite", satellite);
    for (const { id, kind } of layerKindsRef.current) {
      if (kind === "ground") vis(id, !satellite);
      if (kind === "building") vis(id, !satellite && mode3d || (!satellite && id === "building"));
      if (kind === "road") {
        // Keep faint road lines on imagery for orientation; labels stay readable below.
        const layer = map.getLayer(id);
        if (layer?.type === "line") map.setPaintProperty(id, "line-opacity", satellite ? 0.3 : 1);
      }
      if (kind === "label" && map.getLayer(id)?.type === "symbol") {
        const orig = labelPaintRef.current[id] ?? { color: undefined, halo: undefined, haloWidth: undefined };
        try {
          if (satellite) {
            map.setPaintProperty(id, "text-color", "#ffffff");
            map.setPaintProperty(id, "text-halo-color", "rgba(0,0,0,0.85)");
            map.setPaintProperty(id, "text-halo-width", 1.6);
          } else {
            if (orig.color !== undefined) map.setPaintProperty(id, "text-color", orig.color as string);
            if (orig.halo !== undefined) map.setPaintProperty(id, "text-halo-color", orig.halo as string);
            if (orig.haloWidth !== undefined) map.setPaintProperty(id, "text-halo-width", orig.haloWidth as number);
          }
        } catch {
          /* icon-only symbol layers have no text paint */
        }
      }
    }
    vis("lm-day-casing", satellite);
    if (map.getLayer("lm-day")) map.setPaintProperty("lm-day", "line-color", satellite ? "#ffd166" : COLORS.upcoming);
    if (map.getLayer("lm-route-casing")) map.setPaintProperty("lm-route-casing", "line-width", satellite ? 10 : 8);
  }, [satellite, ready, mode3d]);

  const chooseBase = (sat: boolean) => {
    setSatellite(sat);
    try {
      window.localStorage.setItem(SAT_KEY, sat ? "satellite" : "map");
    } catch {
      /* storage unavailable */
    }
  };

  // ---- markers + lines whenever data changes ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    for (const s of data.stops) {
      if (s.lat == null || s.lng == null) continue;
      const el = document.createElement("button");
      el.type = "button";
      el.className = `lm-pin lm-pin-${s.state}`;
      el.style.setProperty("--pin", stopColor(s));
      el.setAttribute("aria-label", `Stop ${s.n}: ${s.title}, ${s.when}`);
      el.innerHTML = `<span>${s.n}</span>`;
      const label = document.createElement("div");
      label.className = `lm-label lm-label-${s.state}`;
      label.textContent = `${s.state === "next" ? "NEXT · " : ""}${s.time}${s.is_demo ? " · DEMO" : ""}`;
      const m = new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([s.lng, s.lat])
        .setPopup(new maplibregl.Popup({ offset: 28, maxWidth: "280px" }).setHTML(popupHtml(s)))
        .addTo(map);
      const lm = new maplibregl.Marker({ element: label, anchor: "top", offset: [0, 4] }).setLngLat([s.lng, s.lat]).addTo(map);
      markersRef.current.push(m, lm);
    }

    const p = data.position;
    const you = document.createElement("div");
    you.className = "lm-you";
    you.innerHTML = `<span class="lm-you-pulse"></span><span class="lm-you-dot" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.5"/></svg></span>`;
    const youLabel = document.createElement("div");
    youLabel.className = "lm-label lm-label-you";
    youLabel.textContent = `Javier · last seen ${p.ago}${p.is_demo ? " · DEMO" : ""}`;
    markersRef.current.push(
      new maplibregl.Marker({ element: you }).setLngLat([p.lng, p.lat]).addTo(map),
      new maplibregl.Marker({ element: youLabel, anchor: "top", offset: [0, 18] }).setLngLat([p.lng, p.lat]).addTo(map),
    );

    const route = map.getSource("lm-route") as GeoJSONSource | undefined;
    route?.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: data.route_to_next?.coordinates ?? [] },
    });
    const day = map.getSource("lm-day") as GeoJSONSource | undefined;
    day?.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: data.day_route.length > 1 ? data.day_route : [] },
    });

    if (!fittedRef.current) {
      fittedRef.current = true;
      fitAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, ready]);

  const fitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const pts: [number, number][] = [[data.position.lng, data.position.lat]];
    for (const s of data.stops) {
      if (s.lat == null || s.lng == null) continue;
      if (s.state === "next" || (next && s.day === next.day)) pts.push([s.lng, s.lat]);
    }
    if (pts.length === 1) {
      map.easeTo({ center: pts[0], zoom: 13.5, duration: 800 });
      return;
    }
    const b = pts.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(pts[0], pts[0]));
    map.fitBounds(b, { padding: { top: 90, bottom: 70, left: 60, right: 60 }, maxZoom: 14.5, duration: 900, pitch: mode3d ? 55 : 0 });
  }, [data, next, mode3d]);

  const flyTo = (s: MapStop) => {
    const map = mapRef.current;
    if (!map || s.lat == null || s.lng == null) return;
    map.flyTo({ center: [s.lng, s.lat], zoom: 16, pitch: mode3d ? 60 : 0, duration: 1400 });
    const idx = markersRef.current.findIndex((m) => {
      const ll = m.getLngLat();
      return Math.abs(ll.lat - s.lat!) < 1e-6 && Math.abs(ll.lng - s.lng!) < 1e-6 && m.getElement().classList.contains("lm-pin");
    });
    const mk = markersRef.current[idx];
    if (mk && !mk.getPopup()?.isOpen()) mk.togglePopup();
  };

  const recenter = () => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({ center: [data.position.lng, data.position.lat], zoom: 15, pitch: mode3d ? 60 : 0, duration: 1200 });
  };

  const toggle3d = () => {
    const map = mapRef.current;
    const to3d = !mode3d;
    setMode3d(to3d);
    map?.easeTo({ pitch: to3d ? 55 : 0, bearing: to3d ? -18 : 0, duration: 800 });
    if (map?.getLayer("building-3d")) map.setLayoutProperty("building-3d", "visibility", to3d ? "visible" : "none");
  };

  // ---- opt-in location sharing (only while this page is open) ----
  const stopSharing = useCallback(() => {
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    setSharing(false);
  }, []);

  const startSharing = () => {
    if (!("geolocation" in navigator)) {
      setShareMsg("This browser doesn't support location sharing.");
      return;
    }
    setShareMsg("Waiting for location permission…");
    watchRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        setSharing(true);
        const t = Date.now();
        if (t - lastSentRef.current < 20000) return; // at most one save every 20 s
        lastSentRef.current = t;
        try {
          const r = await fetch("/api/map/location", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
          });
          if (r.ok) {
            setShareMsg("Sharing your location while this page is open.");
            refresh();
          } else {
            setShareMsg("Location found, but it couldn't be saved.");
          }
        } catch {
          setShareMsg("Location found, but it couldn't be saved.");
        }
      },
      (err) => {
        stopSharing();
        setShareMsg(err.code === err.PERMISSION_DENIED ? "Location permission was denied." : "Couldn't get your location.");
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
    );
  };

  useEffect(() => {
    const onHide = () => stopSharing();
    window.addEventListener("pagehide", onHide);
    const iv = window.setInterval(refresh, 60000);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.clearInterval(iv);
      if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    };
  }, [refresh, stopSharing]);

  const r = data.route_to_next;
  const pos = data.position;

  return (
    <div className="lm">
      <div className="lm-head">
        <div>
          <h1>Live Map</h1>
          <p className="lm-sub">Where Javier was last seen, the next shoot, and the day&apos;s stops.</p>
        </div>
        <div className="lm-actions">
          <button type="button" className={`lm-btn ${sharing ? "lm-btn-on" : "lm-btn-gold"}`} onClick={sharing ? stopSharing : startSharing}>
            {sharing ? "● Sharing · tap to stop" : "Share my location"}
          </button>
          <button type="button" className="lm-btn" onClick={recenter}>Recenter on me</button>
          <button type="button" className="lm-btn" onClick={fitAll}>Show all stops</button>
          <div className="lm-seg" role="group" aria-label="Map or satellite view">
            <button type="button" className={!satellite ? "is-on" : ""} aria-pressed={!satellite} onClick={() => chooseBase(false)}>Map</button>
            <button type="button" className={satellite ? "is-on" : ""} aria-pressed={satellite} onClick={() => chooseBase(true)}>Satellite</button>
          </div>
          <button type="button" className="lm-btn" onClick={toggle3d} aria-pressed={mode3d}>
            {mode3d ? "Switch to 2D" : "Switch to 3D"}
          </button>
        </div>
      </div>
      {shareMsg && <p className="lm-note" role="status">{shareMsg}</p>}

      <div className="lm-grid">
        <div className="lm-mapwrap">
          <div ref={containerRef} className="lm-map" aria-label="Map of Javier's location and upcoming shoots" />
          {mapError && <div className="lm-fallback" role="alert">{mapError}</div>}
          <div className="lm-legend" aria-label="Map legend">
            <span><i className="lm-k-you" /> You (Javier)</span>
            <span><i className="lm-k-next" /> Next shoot</span>
            <span><i className="lm-k-up" /> Upcoming stop</span>
            <span><i className="lm-k-done" /> Completed</span>
            <span><i className="lm-k-route" /> Route to next</span>
            <span><i className="lm-k-day" /> Rest of day</span>
          </div>
          <div className="lm-mode" aria-hidden="true">{mode3d ? "3D" : "2D"}</div>
        </div>

        <aside className="lm-panel">
          <section className="lm-card lm-pos">
            <span className="lm-kicker">Javier&apos;s location {pos.is_demo && <span className="lm-demo">DEMO</span>}</span>
            <strong>Last seen {pos.ago}</strong>
            <p>
              {pos.fallback
                ? "No shared location yet — showing a DEMO position in Fall River, MA. Tap “Share my location” to use the real one."
                : pos.is_demo
                  ? "DEMO sample position near Fall River, MA. Tap “Share my location” to replace it with the real one."
                  : `Shared from this device${pos.accuracy ? ` (±${Math.round(pos.accuracy)} m)` : ""}.`}
            </p>
          </section>

          <section className="lm-card lm-next">
            <span className="lm-kicker">Next up</span>
            {next ? (
              <button type="button" className="lm-nextbtn" onClick={() => flyTo(next)}>
                <span className="lm-num lm-num-next">{next.n}</span>
                <span className="lm-item-body">
                  <strong>{next.title} {next.is_demo && <span className="lm-demo">DEMO</span>}</strong>
                  <span>{next.when} ET{next.service ? ` · ${next.service}` : ""}</span>
                  <span className="lm-addr">{next.address}</span>
                </span>
              </button>
            ) : (
              <p>No upcoming shoots with an address.</p>
            )}
            {next && r && (
              <div className="lm-eta">
                {r.miles != null ? (
                  <>
                    <strong>{r.miles} mi</strong> · about <strong>{r.minutes} min</strong> drive from {pos.is_demo ? "the DEMO position" : "last location"}
                  </>
                ) : (
                  <>Driving route unavailable — straight line shown.</>
                )}
                <a
                  className="lm-dir"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(next.lat != null ? `${next.lat},${next.lng}` : next.address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Directions ↗
                </a>
              </div>
            )}
          </section>

          <section className="lm-card">
            <span className="lm-kicker">{next ? (next.day === "Today" ? "Today's stops" : `${next.day} stops`) : "Stops"}</span>
            <ol className="lm-list">
              {nextDayStops.map((s) => (
                <li key={s.id}>
                  <button type="button" className={`lm-item ${s.state === "next" ? "is-next" : ""}`} onClick={() => flyTo(s)}>
                    <span className={`lm-num lm-num-${s.state}`}>{s.n}</span>
                    <span className="lm-item-body">
                      <strong>{s.title} {s.is_demo && <span className="lm-demo">DEMO</span>}</strong>
                      <span>{s.time} ET · {s.state === "next" ? "Next shoot" : s.state === "completed" ? "Completed" : "Upcoming"}</span>
                      <span className="lm-addr">{s.address}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>

          {data.stops.some((s) => !nextDayStops.includes(s)) && (
            <section className="lm-card">
              <span className="lm-kicker">Other upcoming &amp; recent stops</span>
              <ol className="lm-list">
                {data.stops.filter((s) => !nextDayStops.includes(s)).map((s) => (
                  <li key={s.id}>
                    <button type="button" className="lm-item" onClick={() => flyTo(s)}>
                      <span className={`lm-num lm-num-${s.state}`}>{s.n}</span>
                      <span className="lm-item-body">
                        <strong>{s.title} {s.is_demo && <span className="lm-demo">DEMO</span>}</strong>
                        <span>{s.when} ET</span>
                        <span className="lm-addr">{s.address}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {data.unmapped.length > 0 && (
            <p className="lm-note">Couldn&apos;t place on the map: {data.unmapped.map((u) => `${u.title} (${u.address})`).join("; ")}</p>
          )}
        </aside>
      </div>
    </div>
  );
}
