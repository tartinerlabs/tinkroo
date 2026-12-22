import type { Metadata } from "next";
import AccountSettingsPage from "./account/page";

export const metadata: Metadata = { title: "Settings" };

/** Narrow screens show only the list of sections; wide ones open Account beside it. */
export default function SettingsHomePage() {
  return (
    <div className="hidden lg:block">
      <AccountSettingsPage />
    </div>
  );
}
