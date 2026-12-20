// Gate self-test fixture: a hydration mismatch.
import { Mismatch } from "./mismatch";

export default function Page() {
  return (
    <main>
      <h1>Gate fixture: hydration mismatch</h1>
      <Mismatch />
    </main>
  );
}
