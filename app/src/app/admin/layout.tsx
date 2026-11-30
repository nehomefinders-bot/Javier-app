import { requireAdmin } from "@/lib/auth";

/** Admin-only area. Each page renders the branded AppShell itself. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <>{children}</>;
}
