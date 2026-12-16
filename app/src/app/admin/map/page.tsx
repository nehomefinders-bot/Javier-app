import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { getLiveMapData } from "@/lib/map/data";
import { LiveMapLoader } from "./LiveMapLoader";
import "./map.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live Map – Javier Rosa Photography" };

/** Live Map: where Javier was last seen, his next shoot and the day's stops. Admin only. */
export default async function LiveMapPage() {
  const session = await requireAdmin();
  const data = await getLiveMapData();
  return (
    <AppShell active="map" email={session.email}>
      <LiveMapLoader initial={data} />
    </AppShell>
  );
}
