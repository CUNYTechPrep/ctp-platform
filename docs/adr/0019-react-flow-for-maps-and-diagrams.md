# 0019. React Flow draws the app maps and the diagrams fellows make

- **Status:** Proposed
- **Date:** 2026-12-22

## Context

Each code problem shows a small map of the app it's from, with the part the
fellow writes marked "You are here". System design exercises are answered with
diagrams. If either were an image, a hint could not read it, a screen reader
would get nothing, and a small change would mean drawing it again.

## Decision

We use [React Flow](https://reactflow.dev) (`@xyflow/react`, MIT) for both, and
save them as JSON: boxes and arrows with their names, and nothing about style.
`lib/homework/diagram.ts` checks the JSON on the way in, and `diagram-text.ts`
turns it into a short list of parts and arrows. Screen readers get that list, and so will hints.

Problem text is markdown, drawn with `react-markdown` on the server. HTML in it
is never run.

## Consequences

### Positive

- A diagram can be read, checked and compared, not only looked at.
- Light and dark come from our own tokens.

### Negative

- About 85 KB more JavaScript on the problem page, compressed. Other pages don't load it.
- React Flow draws in the browser, so a map appears a moment after the page.

## Alternatives considered

- **Images.** Nothing can read them.
- **Mermaid.** Good for text, and fellows would have to learn it to draw a table.
- **Excalidraw or tldraw.** Freehand is nicer to draw with and harder to read back.
