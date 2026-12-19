import { fn } from "storybook/test";

// Storybook stand-in for next/navigation. The router is a set of spies, so a
// story's play function can assert on navigation without the browser moving.
// The pathname comes from the story's `parameters.pathname` (see preview.tsx).
export const routerMock = {
  push: fn(),
  replace: fn(),
  refresh: fn(),
  back: fn(),
  forward: fn(),
  prefetch: fn(),
};

let currentPathname = "/";

export function setPathname(pathname: string) {
  currentPathname = pathname;
}

export function usePathname() {
  return currentPathname;
}

export function useRouter() {
  return routerMock;
}

export function useSearchParams() {
  return new URLSearchParams();
}

export function redirect(href: string): never {
  throw new Error(`redirect(${href}) is not available in Storybook`);
}

export function notFound(): never {
  throw new Error("notFound() is not available in Storybook");
}
