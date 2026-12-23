// The platform teams that get a brief, by the module labels their issues carry
// (.github/labels.json). Core is Ryan's and has no TPM. Enterprise Labs teams
// and people on their own projects aren't here on purpose (docs/tpm-brief.md).

/** @type {{ id: string, name: string, section: "tuesday" | "friday", labels: string[] }[]} */
export const TEAMS = [
  { id: "admin", name: "Admin", section: "tuesday", labels: ["module: admin"] },
  { id: "showcase", name: "Showcase and Recruiters", section: "tuesday", labels: ["module: showcase", "module: recruiters"] },
  { id: "partners", name: "Partners and GitHub", section: "tuesday", labels: ["module: partners", "module: github"] },
  { id: "events", name: "Events and Notifications", section: "friday", labels: ["module: events", "module: notifications"] },
  { id: "matching", name: "Matching", section: "friday", labels: ["module: matching"] },
];

/** An issue with this label is one planned feature. */
export const FEATURE_LABEL = "type: feature";
