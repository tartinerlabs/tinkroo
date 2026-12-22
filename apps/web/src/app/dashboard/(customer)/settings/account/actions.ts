"use server";

import * as account from "@web/lib/data/settings/account";
import { refresh } from "next/cache";

// These two change the session cookie, which this response still reads as it
// was: the client refreshes afterwards so the sidebar shows the change too.
export async function changeNameAction(name: string) {
  return account.changeName(name);
}

export async function changePhotoAction(photo: string) {
  return account.changePhoto(photo);
}

export async function logOutDeviceAction(id: string) {
  const result = await account.logOutDevice(id);
  refresh();
  return result;
}

export async function logOutOtherDevicesAction() {
  const result = await account.logOutOtherDevices();
  refresh();
  return result;
}
