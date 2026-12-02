import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_WATERMARK, WATERMARK_POSITIONS, type WatermarkMode, type WatermarkSettings } from "./types";

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function normalizeSettings(raw: Partial<WatermarkSettings> | null | undefined): WatermarkSettings {
  const mode: WatermarkMode = raw?.mode === "text" ? "text" : "logo";
  const position = WATERMARK_POSITIONS.includes(raw?.position as WatermarkSettings["position"])
    ? (raw!.position as WatermarkSettings["position"])
    : DEFAULT_WATERMARK.position;
  const text = (raw?.text ?? DEFAULT_WATERMARK.text).toString().trim().slice(0, 80) || DEFAULT_WATERMARK.text;
  const opacity = clamp(Number(raw?.opacity ?? DEFAULT_WATERMARK.opacity), 0.05, 1);
  const scale = clamp(Number(raw?.scale ?? DEFAULT_WATERMARK.scale), 0.08, 0.9);
  const logo_path = raw?.logo_path?.trim() || null;
  return {
    mode,
    text,
    logo_path,
    opacity,
    position,
    scale,
    updated_at: raw?.updated_at ?? null,
    has_custom_logo: Boolean(logo_path),
  };
}

/** Public shape: never includes the storage path of the logo. */
export function publicSettings(s: WatermarkSettings) {
  const { logo_path: _hide, ...rest } = s;
  void _hide;
  return rest;
}

export function settingsHash(s: WatermarkSettings) {
  return createHash("sha256")
    .update(JSON.stringify({ mode: s.mode, text: s.text, logo: s.logo_path ?? "default", opacity: s.opacity, position: s.position, scale: s.scale }))
    .digest("hex")
    .slice(0, 32);
}

export async function getWatermarkSettings(): Promise<WatermarkSettings> {
  const db = createAdminClient();
  const { data } = await db.from("watermark_settings").select("*").eq("id", 1).maybeSingle();
  return normalizeSettings((data as Partial<WatermarkSettings> | null) ?? null);
}

export async function saveWatermarkSettings(patch: Partial<WatermarkSettings>): Promise<WatermarkSettings> {
  const current = await getWatermarkSettings();
  const next = normalizeSettings({ ...current, ...patch, logo_path: patch.logo_path === undefined ? current.logo_path : patch.logo_path });
  const db = createAdminClient();
  const { error } = await db
    .from("watermark_settings")
    .update({
      mode: next.mode,
      text: next.text,
      logo_path: next.logo_path,
      opacity: next.opacity,
      position: next.position,
      scale: next.scale,
    })
    .eq("id", 1);
  if (error) throw error;
  return getWatermarkSettings();
}
