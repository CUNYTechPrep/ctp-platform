import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * False in the page the server sends, and true once its scripts run. Text typed
 * before that is on the screen and nowhere else, so nothing would save it.
 */
export const useReady = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
