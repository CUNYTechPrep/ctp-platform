// The name of a repo, from its address. Pure, so pages can use it in the browser too.

export const ADDRESS = "https://github.com/";
/** owner/name in lowercase, from the address on a team. */
export const repoOf = (repoUrl: string): string => repoUrl.trim().slice(ADDRESS.length).replace(/\.git$/i, "").toLowerCase();
