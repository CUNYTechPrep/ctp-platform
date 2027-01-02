// Gate self-test fixture: a heading that skips a level, and words that can't be read in the dark.
export default function Page() {
  return (
    <div>
      <h1>Gate fixture: accessibility</h1>
      <h3>Two levels down</h3>
      <p style={{ color: "#222" }}>Nearly black, on a page that is dark in the dark.</p>
    </div>
  );
}
