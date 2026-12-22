type CheckedCoat = { ticket: number; coat: string };

function handBack(checked: CheckedCoat[], line: number[]): (string | null)[] {
  const rack = new Map<number, string>();
  for (const { ticket, coat } of checked) rack.set(ticket, coat);

  return line.map((ticket) => rack.get(ticket) ?? null);
}
