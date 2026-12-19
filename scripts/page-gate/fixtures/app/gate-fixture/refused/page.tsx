// Gate self-test fixture: a staff-only page with no role check. The expectations say it must refuse guests and signed-out viewers.
export default function Page() {
  return (
    <main>
      <h1>Gate fixture: refused page that is not refused</h1>
    </main>
  );
}
