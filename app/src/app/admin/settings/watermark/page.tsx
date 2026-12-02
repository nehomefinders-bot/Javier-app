import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { publicSettings, getWatermarkSettings } from "@/lib/watermark/settings";
import { SettingsTabs } from "../SettingsTabs";
import "../settings.css";
import { WatermarkSettingsForm } from "./WatermarkSettingsForm";
import "./watermark.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Watermark – Javier Rosa Photography" };

export default async function WatermarkSettingsPage() {
  const session = await requireAdmin();
  const settings = publicSettings(await getWatermarkSettings());
  return (
    <AppShell active="settings" email={session.email}>
      <h1>Settings</h1>
      <SettingsTabs active="watermark" />
      <WatermarkSettingsForm initial={settings} />
    </AppShell>
  );
}
