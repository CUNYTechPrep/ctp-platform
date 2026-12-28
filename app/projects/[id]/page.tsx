import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { withViewer } from "@/lib/auth/session";
import { publicProject } from "@/lib/teams/service";

import { ProjectView } from "./project-view";

export const metadata: Metadata = {
  title: "Project | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

// A team's project, for anyone with the address. Who looks doesn't matter, so it never asks (docs/teams.md).
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await withViewer((_session, db) => publicProject(db, id));
  if (!project) notFound();
  return <ProjectView {...project} />;
}
