export function formatBytes(n: number): string {
  if (!n) return "0 MB";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

const LABELS: Record<string, string> = {
  not_uploaded: "Not uploaded",
  uploaded: "Uploaded",
  locked: "Locked",
  released: "Released",
  downloaded: "Downloaded",
};

export const statusLabel = (s: string) => LABELS[s] ?? s;
