# Pieces for the cohort

These were built for the new designs and then left out of the platform, so teams can make them. Use one, take a part of
it, or build your own. Each one has examples that ran as tests in light and dark, but no page uses it yet and nobody
tried it in a real page. They're all in `components/ctp/`, with what they're for on the design system pages.

| Piece | File | How finished it is |
| --- | --- | --- |
| Sprint room | `sprint-room.tsx` | The chart of a sprint, with sizes, away, overdue and today. Dragging, saving and data aren't built |
| Rows that open something | `link-rows.tsx` | Works as it is. Needs a page with real data |
| Meter and figures | `meter.tsx` | Works as it is |
| Choice cards | `choice-cards.tsx` | Works with the keyboard. Not tried in a `Form` |
| AI beside the work | `chat.tsx` (`ChatPanel`, `Suggests`) | Only the look. Nothing asks a model |
| History | `history-list.tsx` | Works as it is. Finding what's new between two versions isn't built |
| Quiet box | `quiet-box.tsx` | Works as it is |
| Pick in the bar | `bar-pick.tsx` | Works as it is. The page has to read the sprint from the address |
| More, as a row | `more.tsx` (`row`) | Works as it is |

To take one, copy its file, its stories and its section in `content/dev-help/design/ctp.mdx`. The sprint room also needs
`stripes-away` and `stripes-late` from `app/globals.css`.
