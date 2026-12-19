// Reads the email behind a magic-link token without consuming it. The plugin
// stores the token under the identifier "magic-link:<token>" (storeToken is
// "plain" in our config) with a JSON value that includes the email.

export type VerificationReader = {
  findVerificationValue(identifier: string): Promise<{ value: string } | null>;
};

export async function readVerificationEmail(reader: VerificationReader, token: string): Promise<string | null> {
  const row = await reader.findVerificationValue(`magic-link:${token}`);
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value) as { type?: unknown; email?: unknown };
    return parsed.type === "magic-link" && typeof parsed.email === "string" ? parsed.email : null;
  } catch {
    return null;
  }
}
