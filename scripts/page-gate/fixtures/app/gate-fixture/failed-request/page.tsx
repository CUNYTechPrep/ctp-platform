// Gate self-test fixture: an image request that fails at the network level (nothing listens on port 59998).
export default function Page() {
  return (
    <main>
      <h1>Gate fixture: failed request</h1>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="http://127.0.0.1:59998/gate-fixture.png" alt="" />
    </main>
  );
}
