import { useAccountItems } from "@mobile/data/account-items";
import { useTRPC } from "@mobile/lib/trpc";
import { usePersisted } from "@mobile/lib/use-persisted";
import { useMutation } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { createContext, type ReactNode, use, useEffect, useRef } from "react";

// The pickup postal code, asked for the first time the customer chooses makers.

type Profile = { postalCode: string; area: string };

type ProfileStore = {
  /** Unset until the customer gives a postal code. */
  profile?: Profile;
  /** False until we know whether there is a postal code. */
  isLoaded: boolean;
  /** Set when that couldn't be loaded: there may be a saved one. */
  isError: boolean;
  isFetching: boolean;
  refetch: () => void;
  setPostalCode: (postalCode: string, area: string) => void;
  /** Forgets the postal code kept on this phone before account sync. */
  clear: () => void;
};

const ProfileContext = createContext<ProfileStore | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const trpc = useTRPC();
  const account = useAccountItems();
  // Kept on this phone, encrypted in the Keychain/Keystore, before account
  // sync; merged into the account at the next login.
  const [local, setLocal, isLocalLoaded] = usePersisted<Profile | null>(
    "profile",
    null,
    SecureStore,
  );
  const setPostalCode = useMutation(
    trpc.customer.setPostalCode.mutationOptions(account.saveOptions),
  );
  const { mutateAsync: mergeAsync } = useMutation(
    trpc.customer.merge.mutationOptions(account.mergeOptions),
  );
  const { userId } = account;
  const mergedFor = useRef<string>(undefined);

  useEffect(() => {
    // Forgotten at logout, so the next login merges again.
    if (!userId) mergedFor.current = undefined;
    if (!userId || !local || mergedFor.current === userId) return;
    mergedFor.current = userId;
    mergeAsync({ saved: [], cart: [], postalCode: local.postalCode })
      .then((result) => {
        if (result.ok) setLocal(() => null);
      })
      .catch(() => {});
  }, [userId, local, mergeAsync, setLocal]);

  const pickup = account.items?.pickup;
  // The copy of the items kept on this phone leaves the postal code out, so
  // until they are fetched again there is an area without one.
  const isCodeKnown = !!account.items && (!pickup || !!pickup.postalCode);

  const store: ProfileStore = {
    profile: account.loggedIn
      ? ((isCodeKnown ? pickup : undefined) ?? local ?? undefined)
      : (local ?? undefined),
    isLoaded: account.loggedIn ? isCodeKnown : isLocalLoaded,
    isError: account.isFetchError && !isCodeKnown,
    isFetching: account.isFetching,
    refetch: account.refetch,
    setPostalCode: (postalCode, area) => {
      if (!account.loggedIn) {
        setLocal(() => ({ postalCode, area }));
        return;
      }
      account.update((items) => ({ ...items, pickup: { postalCode, area } }));
      setPostalCode.mutate({ postalCode });
    },
    clear: () => setLocal(() => null),
  };

  return <ProfileContext value={store}>{children}</ProfileContext>;
}

export function useProfile() {
  const store = use(ProfileContext);
  if (!store) throw new Error("useProfile must be used inside ProfileProvider");
  return store;
}
