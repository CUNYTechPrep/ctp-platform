// The syllabus and the class docs, by their addresses. Both are in one file of the track. Pure, for the pages, the file and the stories.

/** The class docs, by their address under /class-docs. In the file each is a heading with its title. */
export const CLASS_PAGES = [
  { slug: "homework-guide", title: "Homework guide", about: "How homework works on your track." },
  { slug: "ladder", title: "Fellow ladder", about: "The levels of a fellow engineer, and how you move up." },
  { slug: "interview-prep", title: "Interview prep", about: "How to get ready for interviews." },
] as const satisfies readonly { slug: string; title: string; about: string }[];
export type ClassPage = (typeof CLASS_PAGES)[number];
export const pageFrom = (slug: string): ClassPage | null => CLASS_PAGES.find((page) => page.slug === slug) ?? null;

export const SYLLABUS = "/syllabus";
export const SHOW = "/syllabus/show";
export const CLASS_DOCS = "/class-docs";
/** Where the class docs open. CLASS_DOCS itself was the address of the syllabus, and still leads there. */
export const CLASS_DOCS_START = `${CLASS_DOCS}/${CLASS_PAGES[0].slug}`;
export const LAST_WEEK = 20;
