// Gate self-test fixture: the page itself fails on the server.
export const dynamic = "force-dynamic";

export default function Page(): never {
  throw new Error("gate fixture: server render failure");
}
