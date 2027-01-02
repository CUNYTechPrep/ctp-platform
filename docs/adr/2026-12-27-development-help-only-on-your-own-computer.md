# Help for building the platform is apart, and only on your own computer

- **Status:** Superseded by [Docs are for everyone who's signed in](2027-01-02-docs-for-everyone-signed-in.md)
- **Date:** 2026-12-27

## Context

The help pages had two kinds of pages in one menu: how to use the platform, and how to build it. Most people only need the first. The dev
docs were only on GitHub, away from the design system that they talk about.

## Decision

- **`/docs` is for using the platform.** Every platform has it.
- **`/dev-help` is for building it**: the files in `docs/`, the decision records and the design system. It's only there when the app
  and its database are on your own computer or in your Codespace.
- **A deployed build doesn't contain it.** A small Vite plugin leaves those pages out, and stops the build if something else brings them in.
  The pages check at run time too.
- **The dev docs stay plain Markdown.** GitHub and the app show the same files, with `react-markdown` and `remark-gfm` for tables.

The page to check a browser for the code runner goes with it, because it's for building the runner.

## Consequences

### Positive

- The help menu is shorter, and has nothing in it about code.
- The dev docs have a menu and a search, and a test finds links in them that go nowhere.
- A deployed platform is smaller, without the stories.

### Negative

- Nobody can look at the design system on staging. Run the platform to see it.
- To check a fellow's browser for the code runner, someone has to run the platform on that computer.
- Two more small libraries: `remark-gfm` and `github-slugger`. Both came with Fumadocs already.

## Alternatives considered

- **Only hide the links.** The pages and all stories would still be in every deployed platform.
- **Turn the dev docs into MDX with settings at the top.** GitHub would show those settings, and every doc would need them.
