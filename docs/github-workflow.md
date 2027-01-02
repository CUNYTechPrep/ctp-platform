# How teams use GitHub

Each team plans in issues, ships in PRs, and keeps its own GitHub Project current.
The TPM for the sprint owns that.

## Issues

Open issues from the templates (**New issue**):

| Template | For | Label |
| --- | --- | --- |
| Feature | A user story with acceptance criteria, from the staff wishlist | `type: feature` |
| Bug | Something that doesn't work, with steps, using fake people only | `type: bug` |
| Data question | An analysis of the platform's data, with the views it uses and a privacy check | `type: data` |
| Experiment proposal | An experiment's hypothesis, variants, metric, size and approval ([experiments.md](experiments.md)) | `type: experiment` |

The team writes its own issues: staff give a wishlist for the module, and the team
breaks it down together. The TPM brings questions about it to the platform owner.

## Labels

`.github/labels.json` is the list every team shares. The **Labels** workflow
creates and updates them when the file changes on `main` (it never deletes
labels). To add one, change the file in a PR.

| Group | Labels |
| --- | --- |
| Type | `type: feature`, `type: bug`, `type: chore`, `type: docs`, `type: data`, `type: experiment` |
| Size | `size: small`, `medium`, `large`: 1, 2 and 4 points on the team's sprint. No size counts as medium |
| Module | `module: core`, `admin`, `showcase`, `recruiters`, `partners`, `github`, `events`, `notifications`, `matching` |
| Section | `section: tuesday`, `section: friday` |
| Priority | `priority: high` (blocks another team or a deadline), `medium`, `low` |
| Status | `status: blocked`, `status: needs stakeholder` |
| Flags | `schema change`, `cross-team` (bring to the TPM sync), `rotation: devops`, `rotation: security`, `good first issue`, `live coding` (the instructor codes it in class) |

## Pull requests

The PR template asks for a Before and After, the approach, and the definition
of done from `AGENTS.md`. Try a PR on your own computer, and on staging once it's
merged ([deploys.md](deploys.md#trying-a-change)). Shared paths need a code owner's review
([migrations.md](migrations.md#code-owners)). Link the issue with `Closes #n`.

A PR that changes protected code or starts to use some, like the router or
someone's homework, waits for Ryan's review. A comment on the PR says what it's
about: [protected-code.md](protected-code.md).

## The team's Project

Each platform team has its own GitHub Project in the CUNYTechPrep organization. The team
picks who has which role each sprint (TPM, DevOps, Security, Platform) on its own page of
the platform, `/me/sprint`. That's where role badges will go by, so don't keep a second list.

| Field | Values |
| --- | --- |
| Status | Backlog, Ready, In progress, In review, Done |
| Module | Same as the module labels |
| Milestone | "Week 3" to "Week 13": the class a feature is due by. GitHub's own field, set on the issue |
| Size | S, M, L |

Views: a board and a roadmap. For the weekly TPM sync, search the repo's issues for
`is:open label:"status: blocked","cross-team"`, which finds every team's.

### Planned features

From Week 2, each team writes the features it plans to build, one sprint at a time.

- One Feature issue per planned feature, with its module label. A draft card in
  the Project can't have a milestone.
- Its milestone is the week it's due, for the sprint that's on. That's the only place the due week lives.
- For later? Leave the milestone empty. It's in the team's Backlog, and nobody has to say when.
- Smaller tasks go under it as sub-issues, with `type: chore` or no type label,
  so they don't count as features.
- Close it once it works in the running app, not when the PR merges. PRs close
  the sub-issues.

A team whose repo has the [GitHub app](github-app.md) earns a badge for each week that it finishes. The TPM gets a brief from this list twice a week: [tpm-brief.md](tpm-brief.md).

### What the TPM keeps current

- Every open issue for the team is in its Project with Module and Size, and every feature of this sprint has a milestone and a size label. The sprint counts the label, not the Project's Size.
- Status matches reality by the end of each class.
- Blocked items have `status: blocked` and a comment saying what they wait on.
- Anything that touches another team gets `cross-team` before the TPM sync.

A TPM can link this history as evidence in their weekly entry.

## One-time setup (Ryan)

Org-level settings that a PR can't change:

1. **A Project per platform team,** before Week 2: in the CUNYTechPrep organization,
   **Projects → New project → Board**. Add the fields above.
2. **Auto-add:** in each Project's **Workflows**, turn on **Auto-add to
   project** for `CUNYTechPrep/ctp-platform` with the filter `is:issue,pr is:open` and the
   team's module labels, and **Item closed → Done**. These built-in workflows need no token.
3. **Link the repo:** in the repo's **Projects** tab, link each Project, so it
   shows on the repo.
4. **Fellows' access:** give each team **Write** on its Project (and on the
   repo), so TPMs can move cards. Setting a milestone needs at least **Triage**
   on the repo. Editing the Project isn't enough.
5. **Milestones:** run the **Milestones** workflow from the Actions tab, once
   with "Only list what would change" ticked and once without.
6. **Labels:** after this merges, the Labels workflow runs. You can also run it
   by hand from the Actions tab.
