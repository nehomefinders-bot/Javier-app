export const WATERMARK_POSITIONS = [
  "center",
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
  "tiled",
] as const;
export type WatermarkPosition = (typeof WATERMARK_POSITIONS)[number];
export type WatermarkMode = "logo" | "text";

export interface WatermarkSettings {
  mode: WatermarkMode;
  text: string;
  logo_path: string | null;
  /** 0.05–1 */
  opacity: number;
  position: WatermarkPosition;
  /** 0.08–0.9, size vs the photo's shorter edge */
  scale: number;
  updated_at: string | null;
  /** True when a custom logo is stored (otherwise the built-in Javier logo is used). */
  has_custom_logo: boolean;
}

export const DEFAULT_WATERMARK: Omit<WatermarkSettings, "updated_at" | "has_custom_logo"> = {
  mode: "logo",
  text: "Javier Rosa Photography",
  logo_path: null,
  opacity: 0.35,
  position: "center",
  scale: 0.4,
};

export const PREVIEW_MAX_EDGE = 1200;
export const PREVIEW_JPEG_QUALITY = 76;
export const WATERMARK_LOGO_PATH = "watermark/logo.png";

export interface SamplePhoto {
  photo_id: string;
  filename: string;
  is_sample: boolean;
  /** Signed URL of the watermarked preview only. Never an original. */
  url: string;
}

export interface SampleGallery {
  gallery_id: string;
  project_id: string;
  customer_id: string;
  title: string;
  photos: SamplePhoto[];
}

export interface SamplesResponse {
  ok: true;
  kind: "preview";
  ttl_seconds: number;
  samples_only: boolean;
  galleries: SampleGallery[];
}

/** In-app hrefs for the locked customer gallery (session cookie, never a signed original). */
export interface GalleryPreviewLink {
  photo_id: string;
  filename: string;
  is_sample: boolean;
  href: string;
}
