import { redirect } from "next/navigation";

/** The dashboard design at "/" is the admin home. */
export default function AdminHome() {
  redirect("/");
}
