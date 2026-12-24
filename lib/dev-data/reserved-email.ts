// Fake-people guard for the seed. The seed only writes into a database whose
// people are all fake, so a real person's row can never sit next to seed rows
// (and a fellow can never get a real classmate's data by running the seed
// against the wrong DATABASE_URL). "Fake" means the email uses a domain that
// RFC 2606 / RFC 6761 reserve and that can never belong to a real mailbox.

const RESERVED_DOMAINS = new Set(["example.com", "example.net", "example.org"]);
const RESERVED_TLDS = new Set(["example", "test", "invalid", "localhost"]);

/** True when the address is at a reserved domain (example.com, *.example.org, *.test and so on). */
export function isReservedEmail(email: string): boolean {
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) return false;
  const domain = email.slice(at + 1).trim().toLowerCase().replace(/\.$/, "");
  if (RESERVED_DOMAINS.has(domain)) return true;
  for (const base of RESERVED_DOMAINS) {
    if (domain.endsWith(`.${base}`)) return true;
  }
  const tld = domain.slice(domain.lastIndexOf(".") + 1);
  return RESERVED_TLDS.has(tld);
}

/** Counts the addresses that are not at a reserved domain. Never returns the addresses themselves. */
export function countRealEmails(emails: readonly string[]): number {
  return emails.filter((email) => !isReservedEmail(email)).length;
}
