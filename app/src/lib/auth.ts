import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export interface Session {
  userId: string;
  email: string;
  profile: Profile;
}

/** Current user + profile, or null if signed out. */
export async function getSession(): Promise<Session | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, role, customer_id")
    .eq("id", user.id)
    .single<Profile>();

  if (!profile) return null;
  return { userId: user.id, email: user.email ?? profile.email, profile };
}

export function isAdmin(session: Session | null): boolean {
  return session?.profile.role === "admin";
}

/** For admin pages and actions. Redirects anyone else. */
export async function requireAdmin(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/portal");
  return session;
}

/** For customer portal pages. Admins are sent to /admin. */
export async function requireCustomer(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.profile.role === "admin") redirect("/admin");
  return session;
}
