import Link from "next/link";

const TABS = [
  ["profile", "Business Profile", "/admin/settings"],
  ["services", "Services & job times", "/admin/settings/services"],
  ["scheduling", "Scheduling", "/admin/settings/scheduling"],
  ["notifications", "Notifications", "/admin/settings/notifications"],
  ["intake", "Booking form", "/admin/settings/intake"],
  ["watermark", "Watermark", "/admin/settings/watermark"],
] as const;

export function SettingsTabs({ active }: { active: (typeof TABS)[number][0] }) {
  return (
    <nav className="st-tabs" aria-label="Settings">
      {TABS.map(([key, label, href]) => (
        <Link key={key} href={href} className={key === active ? "on" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
