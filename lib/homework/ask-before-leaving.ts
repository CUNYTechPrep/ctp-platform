// The browser asks before a tab closes on unsaved work. It doesn't when they
// follow a link in the app or go back, because then the tab stays open. This does.

const QUESTION = "Your last changes here aren't saved, and leaving loses them. Leave anyway?";

/** On a link that changes only a part of the page, like how much of a timeline it shows. What they typed stays, so nobody asks. */
export const KEEPS_WORK = { "data-keeps-work": "" };

/** Whether this click opens another page of the app in this tab. */
export function opensAnotherPage(event: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">, link: Pick<HTMLAnchorElement, "href" | "target" | "download"> & { dataset?: DOMStringMap }, here: string): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  if ((link.target && link.target !== "_self") || link.download || link.dataset?.keepsWork !== undefined) return false;
  const [to, from] = [new URL(link.href, here), new URL(here)];
  // The browser asks by itself when they leave for another site.
  return to.origin === from.origin && (to.pathname !== from.pathname || to.search !== from.search);
}

/** The part of the browser's Navigation API that this needs. Its types aren't in the DOM's yet. */
type Navigate = Event & { navigationType: string; hashChange: boolean; destination?: { url: string } };
type Navigation = Pick<EventTarget, "removeEventListener"> & { addEventListener(type: "navigate", listener: (event: Navigate) => void): void };

/** Asks before signing out, when something on the page would keep the tab from closing. True when they may go on. */
export function maySignOut(): boolean {
  const closing = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(closing);
  return !closing.defaultPrevented || window.confirm("Something on this page isn't saved, and signing out loses it. Sign out anyway?");
}

let agreed = false;
/** They said yes already, so the browser doesn't ask again when the page goes. */
export function leaveWithoutAsking(yes = true) {
  agreed = yes;
}
export const agreedToLeave = () => agreed;

/** Several things on a page can ask, like a note on each part of an entry. One answer is for all of them. */
const asked = new WeakSet<Event>();

/** Asks for as long as `losing` says that something would be lost. `keeps` is for a page that has what they typed too, like the next step. Returns how to stop. */
export function askBeforeLeaving(losing: () => boolean, ask: (question: string) => boolean = (question) => window.confirm(question), question = QUESTION, keeps: (to: URL) => boolean = () => false): () => void {
  /** True when they'd lose something and want to stay. */
  const stays = (event: Event) => {
    if (asked.has(event) || !losing()) return false;
    asked.add(event);
    return !ask(question);
  };
  const onClick = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!link || !opensAnotherPage(event, link, window.location.href) || keeps(new URL(link.href)) || !stays(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  // Back and Forward can only be stopped where the browser has the Navigation API. A Back that follows no click on the page can't be.
  const onNavigate = (event: Navigate) => {
    if (event.navigationType !== "traverse" || !event.cancelable || event.hashChange || (event.destination && keeps(new URL(event.destination.url))) || !stays(event)) return;
    event.preventDefault();
  };
  const { navigation } = window as { navigation?: Navigation };
  // On the window and on the way down, so it's before the app's own links hear of it.
  window.addEventListener("click", onClick, true);
  navigation?.addEventListener("navigate", onNavigate);
  return () => {
    window.removeEventListener("click", onClick, true);
    navigation?.removeEventListener("navigate", onNavigate as (event: Event) => void);
  };
}
