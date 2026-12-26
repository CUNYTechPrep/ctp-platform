// What `storybook/test` is in the app itself (scripts/stories/plugin.ts). The design system
// page shows the stories, and never runs their tests, so none of the test code has
// to go to anyone's browser. Only `fn` does something: stories use it as an action.

type Fn = (...args: never[]) => unknown;

export function fn(first?: Fn) {
  let does = first;
  const calls: unknown[][] = [];
  const mock = (...args: unknown[]) => {
    calls.push(args);
    return (does as ((...given: unknown[]) => unknown) | undefined)?.(...args);
  };
  const set = (next: Fn | undefined) => {
    does = next;
    return mock;
  };
  const forget = () => {
    calls.length = 0;
    return mock;
  };
  return Object.assign(mock, {
    mock: { calls, get lastCall() { return calls.at(-1); } },
    mockImplementation: set,
    mockReturnValue: (value: unknown) => set(() => value),
    mockResolvedValue: (value: unknown) => set(() => Promise.resolve(value)),
    mockRejectedValue: (error: unknown) => set(() => Promise.reject(error)),
    mockClear: forget,
    mockReset: () => {
      does = first;
      return forget();
    },
    mockRestore: forget,
  });
}

const onlyInTests = () => {
  throw new Error("This only works in a story test.");
};
export const expect = onlyInTests;
export const fireEvent = onlyInTests;
export const spyOn = onlyInTests;
export const userEvent = onlyInTests;
export const waitFor = onlyInTests;
export const within = onlyInTests;
