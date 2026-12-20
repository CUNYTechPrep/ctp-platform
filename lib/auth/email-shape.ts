// Cheap shape check for an email string from a query or form. It is not a
// validity test: the magic-link plugin and the policy decide what to do with it.

export function isEmailShaped(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
