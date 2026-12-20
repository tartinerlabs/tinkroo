import { getMode, MODE_HOME } from "@mobile/lib/mode";
import { Redirect } from "expo-router";

/** Opens the app in the mode used last. */
export default function Index() {
  return <Redirect href={MODE_HOME[getMode()]} />;
}
