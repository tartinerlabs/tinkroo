import { redirect } from "next/navigation";

/** Maker mode opens on Requests. */
export default function MakerPage() {
  redirect("/maker/requests");
}
