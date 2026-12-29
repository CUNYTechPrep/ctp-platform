// The parts of the class docs. Pure, for the pages, the file and the stories.

/** The pages that aren't the syllabus, by their address under /class-docs. In the file each is a heading with its title. */
export const CLASS_PAGES = [
  { slug: "homework-guide", title: "Homework guide", about: "How homework works on your track." },
  { slug: "ladder", title: "Fellow ladder", about: "The levels of a fellow engineer, and how you move up." },
  { slug: "interview-prep", title: "Interview prep", about: "How to get ready for interviews." },
] as const satisfies readonly { slug: string; title: string; about: string }[];
export type ClassPage = (typeof CLASS_PAGES)[number];
export const pageFrom = (slug: string): ClassPage | null => CLASS_PAGES.find((page) => page.slug === slug) ?? null;

export const SYLLABUS = "/class-docs";
export const SHOW = "/class-docs/show";
export const LAST_WEEK = 20;
