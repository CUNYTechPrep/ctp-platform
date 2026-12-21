// Stable bucketing: the same unit and salt always land in the same place, on
// every request and every Worker, with nothing stored. SHA-256 through Web
// Crypto, which Workers and Node both have.

/** A number in [0, 1) from the SHA-256 of the input. */
export async function unitInterval(input: string): Promise<number> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  const view = new DataView(digest);
  return view.getUint32(0) / 2 ** 32;
}

/** True for a stable share of inputs: `percent` of 100. */
export async function inPercent(input: string, percent: number): Promise<boolean> {
  if (percent <= 0) return false;
  if (percent >= 100) return true;
  return (await unitInterval(input)) * 100 < percent;
}

/** Picks a key by weight from a point in [0, 1). Weights need not sum to 100. */
export function pickWeighted<K extends string>(point: number, options: readonly { key: K; weight: number }[]): K {
  const total = options.reduce((sum, option) => sum + option.weight, 0);
  let edge = 0;
  for (const option of options) {
    edge += option.weight / total;
    if (point < edge) return option.key;
  }
  return options[options.length - 1].key;
}
