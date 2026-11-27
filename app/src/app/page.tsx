import { redirect } from "next/navigation";

export default function Home() {
  // Peter's public booking page will live at /book.
  redirect("/dashboard");
}
