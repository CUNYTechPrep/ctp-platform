// Gate self-test fixture: a real page that renders the not-found page.
import { notFound } from "next/navigation";

export default function Page(): never {
  notFound();
}
