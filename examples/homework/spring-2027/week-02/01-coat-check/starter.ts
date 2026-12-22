type CheckedCoat = { ticket: number; coat: string };

function handBack(checked: CheckedCoat[], line: number[]): (string | null)[] {
  const rack = new Map<number, string>();
  // Your code here: put every coat on the rack.

  return line.map((ticket) => rack.get(ticket) ?? null);
}

console.log(handBack([{ ticket: 7, coat: "red parka" }], [7]));
