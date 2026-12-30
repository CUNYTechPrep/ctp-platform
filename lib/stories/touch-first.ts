import { spyOn } from "storybook/test";

const nothing = () => {};

/** A phone or a tablet, for a story's `beforeEach`. */
export function touchFirst() {
  const spy = spyOn(window, "matchMedia").mockImplementation((media) => ({ matches: media === "(pointer: coarse)", media, addEventListener: nothing, removeEventListener: nothing, addListener: nothing, removeListener: nothing }) as unknown as MediaQueryList);
  return () => spy.mockRestore();
}
