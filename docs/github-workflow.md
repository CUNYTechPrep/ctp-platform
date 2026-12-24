# How teams use GitHub

Each team plans in issues, ships in PRs, and keeps its column of the shared
Projects board current. The TPM for the week owns that.

## Issues

Open issues from the templates (**New issue**):

| Template | For | Label |
| --- | --- | --- |
| Feature | A user story with acceptance criteria, from the staff stakeholder's requirements | `type: feature` |
| Bug | Something that doesn't work, with steps, using fake people only | `type: bug` |
| Data question | A Data team analysis, with the views it uses and a privacy check | `type: data` |
| Experiment proposal | An experiment's hypothesis, variants, metric, size and approval ([experiments.md](experiments.md)) | `type: experiment` |

The team writes its own issues: the TPM gets the requirements from the staff
stakeholder, and the team breaks them down together.

## Labels

`.github/labels.json` is the list every team shares. The **Labels** workflow
creates and updates them when the file changes on `main` (it never deletes
labels). To add one, change the file in a PR.

| Group | Labels |
| --- | --- |
| Type | `type: feature`, `type: bug`, `type: chore`, `type: docs`, `type: data`, `type: experiment` |
| Module | `module: core`, `admin`, `showcase`, `recruiters`, `partners`, `github`, `events`, `notifications`, `matching` |
| Section | `section: tuesday`, `section: friday` |
| Priority | `priority: high` (blocks another team or a deadline), `medium`, `low` |
| Status | `status: blocked`, `status: needs stakeholder` |
| Flags | `schema change`, `cross-team` (bring to the TPM sync), `rotation: devops`, `rotation: security`, `good first issue` |

## Pull requests

The PR template asks for a Before and After, the approach, and the definition
of done from `CLAUDE.md`. CI comments a preview URL on each PR
([deploys.md](deploys.md)). Shared paths need a code owner's review
([migrations.md](migrations.md#code-owners)). Link the issue with `Closes #n`.

## The Projects board

One board for the whole platform, in the CUNYTechPrep organization. Each team
works from its own saved view.

| Field | Values |
| --- | --- |
| Status | Backlog, Ready, In progress, In review, Done |
| Team | One option per team, for example "Tue 1 Core and Admin", "Fri Data" |
| Module | Same as the module labels |
| Week | 1 to 13 |
| Size | S, M, L |

Views: one board view per team (filtered by Team), a table of everything
`status: blocked` or `cross-team` for the weekly TPM sync, and a roadmap by Week.

### What the TPM keeps current

- Every open issue for the team is on the board with Team, Module, Week and Size.
- Status matches reality by the end of each class.
- Blocked items have `status: blocked` and a comment saying what they wait on.
- Anything that touches another team gets `cross-team` before the TPM sync.

This history is what the career ladder's TPM badge is judged on.

## One-time setup (Ryan)

Org-level settings that a PR can't change:

1. **Projects board:** in the CUNYTechPrep organization, **Projects → New
   project → Board**, named "CTP platform". Add the fields above.
2. **Auto-add:** in the project's **Workflows**, turn on **Auto-add to
   project** for `CUNYTechPrep/ctp-platform` with the filter `is:issue,pr is:open`,
   and **Item closed → Done**. These built-in workflows need no token.
3. **Link the repo:** in the repo's **Projects** tab, link the board, so it
   shows on the repo.
4. **Fellows' access:** give the fellows' GitHub team **Write** on the project
   (and on the repo), so TPMs can move cards.
5. **Labels:** after this merges, the Labels workflow runs. You can also run it
   by hand from the Actions tab.
