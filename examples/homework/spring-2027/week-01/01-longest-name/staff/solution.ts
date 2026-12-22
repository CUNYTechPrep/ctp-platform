function longestName(names: string[]): string | null {
  let longest: string | null = null;
  for (const name of names) {
    if (longest === null || name.length > longest.length) longest = name;
  }
  return longest;
}
