import { redirect } from "next/navigation";

/** Who has which role is on the team's page now, with the sprint it's for. */
export default function TeamRolesPage() {
  redirect("/me/team");
}
