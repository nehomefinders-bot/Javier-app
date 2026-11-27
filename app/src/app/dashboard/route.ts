import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

/** Sends each role to its home: admins to /admin, customers to /portal. */
export async function GET(request: Request) {
  const session = await getSession();
  const origin = new URL(request.url).origin;
  if (!session) return NextResponse.redirect(new URL("/login", origin));
  return NextResponse.redirect(
    new URL(session.profile.role === "admin" ? "/admin" : "/portal", origin),
  );
}
