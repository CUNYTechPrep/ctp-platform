import { redirect } from "next/navigation";

/** Who has which role is on the plan now, with the sprint it's for. */
export default function TeamRolesPage() {
  redirect("/me/team/plan");
}
