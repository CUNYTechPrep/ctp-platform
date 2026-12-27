import Link from "next/link";

export default function NotFound() {
  return (
    <div data-not-found>
      <h1>Page not found</h1>
      <p>
        <Link href="/">Back to the platform</Link>
      </p>
    </div>
  );
}
