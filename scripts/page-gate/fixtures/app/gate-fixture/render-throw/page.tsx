// Gate self-test fixture: a render-time throw.
import { Thrower } from "./thrower";

export default function Page() {
  return (
    <main>
      <h1>Gate fixture: render-time throw</h1>
      <Thrower />
    </main>
  );
}
