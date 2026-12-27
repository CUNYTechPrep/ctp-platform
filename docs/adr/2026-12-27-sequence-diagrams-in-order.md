# A sequence diagram is a list in order, drawn as a grid

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Some design questions are about what happens step by step: who asks whom, and what comes back.
Our diagrams of tables and systems show what there is, and not in which order. A sequence diagram
is people and services across the top, and arrows below them from first to last.

We draw the other diagrams with [React Flow](2026-12-22-react-flow-for-maps-and-diagrams.md),
where everything can go anywhere. In a sequence, a place on the page means something.

## Decision

- A sequence is a third type of diagram, saved in the same JSON. The order of the boxes and the
  order of the arrows are the diagram. Where a box sits doesn't count.
- An arrow can be a reply (`reply`), and can go to where it starts. The same arrow can be there twice.
- The picture is our own grid of HTML, and it's changed with lists, forms and the chat, not by dragging.
- `diagrams: sequence` makes it the type an exercise starts with.
- There are no loops, choices or notes.

## Consequences

### Positive

- All of it works with a keyboard and on a phone, and long words wrap.
- The interviewer, a hint and a screen reader get the steps in order, with the numbers in the picture.

### Negative

- Nothing in it can be dragged.
- We have a second way to draw to look after.

## Alternatives considered

- **React Flow with fixed rows:** we'd undo most of what it does, and long labels would run into each other.
- **Mermaid:** it's a big library to load, and a fellow would write its language, or we'd write it for them.
