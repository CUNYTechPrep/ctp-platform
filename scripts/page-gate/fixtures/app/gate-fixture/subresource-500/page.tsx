// Gate self-test fixture: an image that the API answers with HTTP 500.
export default function Page() {
  return (
    <main>
      <h1>Gate fixture: failing image</h1>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/api/gate-fixture/broken" alt="" />
    </main>
  );
}
