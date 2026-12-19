import Link from "next/link";

export default function NotFound() {
  return (
    <main data-not-found>
      <h1>Page not found</h1>
      <p>
        <Link href="/">Back to the home page</Link>
      </p>
    </main>
  );
}
