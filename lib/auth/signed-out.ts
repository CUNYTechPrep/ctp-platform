// Tells every open tab that someone just signed out, also a tab with something that the browser couldn't keep. No server code.

const NAME = "ctp-signed-out";

export function tellSignedOut() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(NAME);
  channel.postMessage(null);
  channel.close();
}

/** Gives back what stops it. */
export function onSignedOut(then: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(NAME);
  channel.onmessage = then;
  return () => channel.close();
}
