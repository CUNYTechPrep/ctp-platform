// Where the dev docs are in the app. They're the Markdown files in docs/, as they
// are, so GitHub shows the same text. Their links are written for GitHub, and this
// turns them into addresses here.

export const DEV_HELP = "/dev-help";
const REPO = "https://github.com/CUNYTechPrep/ctp-platform";

/** docs/local.md → ["local"], docs/adr/README.md → ["adr"]. */
export const slugsOf = (file: string): string[] => file.replace(/^docs\//, "").replace(/\.md$/, "").split("/").filter((part, at, all) => !(part === "README" && at === all.length - 1));

export const addressOf = (file: string): string => [DEV_HELP, ...slugsOf(file)].join("/");

/** "docs/adr" and "../auth.md" → "docs/auth.md". Null when it leaves the repo. */
function join(folder: string, path: string): string | null {
  const parts = path.startsWith("/") ? [] : folder.split("/").filter(Boolean);
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.join("/");
}

/**
 * A link in one of the files in docs/, as an address that works in the app: another
 * dev doc opens here, and any other file of the repo opens on GitHub.
 */
export function linkFrom(file: string, href: string): string {
  if (href === "" || href.startsWith("#") || /^[a-z][a-z\d+.-]*:|^\/\//i.test(href)) return href;
  const [, path = "", rest = ""] = /^([^?#]*)(.*)$/.exec(href)!;
  const target = join(file.split("/").slice(0, -1).join("/"), decodeURI(path));
  if (target === null) return href;
  if (/^docs\/.+\.md$/.test(target)) return `${addressOf(target)}${rest}`;
  // A name with a dot in it is a file, and anything else a folder.
  return `${REPO}/${/\.[^/]+$/.test(target) ? "blob" : "tree"}/main/${target}${rest}`;
}
