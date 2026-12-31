# A semester's homework repo

Each semester has a private repo with its homework ([the files](homework.md#the-files)). An instructor edits it on GitHub, and presses **Resync** on
`/admin/homework` to bring the changes in. This page is for whoever sets that up.

## What Resync does

1. Finds the repo whose `homework.json` names the semester.
2. Takes the newest commit of its default branch, and stops unless **Check homework** passed on it. The platform never runs code, so that check is what
   says that the solutions pass their tests.
3. Reads the files and saves them like [any import](homework.md#checking-and-importing): all of them or nothing, and only as drafts.

- **Who:** an instructor, for a semester they teach in, and only the homework of their own track
- **What's out stays as it is.** A new version of it waits for **Publish now**
- **Nothing is deleted.** Homework that's gone from the repo stays on the platform. Hold it back if it isn't out yet
- The audit log says who resynced, and from which commit
- When something is wrong, the page names the folder and nothing more. The check in the repo says the rest

`HOMEWORK_IMPORT_TOKEN` and `--send` still work, for sending a folder from a computer.

## The check

Put this in the homework repo as `.github/workflows/check.yml`. Keep the job's name, because the platform looks for it.

```yaml
name: Homework
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
jobs:
  check:
    name: Check homework
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          path: homework
          persist-credentials: false
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          repository: CUNYTechPrep/ctp-platform
          path: platform
          persist-credentials: false
      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
        with:
          package_json_file: platform/package.json
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 24
      - run: pnpm install --frozen-lockfile
        working-directory: platform
      - run: pnpm homework:import ../homework
        working-directory: platform
```

## The app that reads it

The platform reads the repo as a small GitHub app of its own. It's not the one that teams install, so no team gives the platform access to its files.
Register it in the CUNYTechPrep organization, under **Settings, Developer settings, GitHub Apps**:

| Setting | Value |
| --- | --- |
| Name | CTP Homework |
| Homepage URL | The platform's address |
| Webhook | Off |
| Repository permissions | **Contents:** read-only. **Checks:** read-only. **Metadata** comes with them |
| Organization and account permissions | None |
| Where it can be installed | Only on this account |

Install it with **Only select repositories**, and pick the homework repos. For a new semester, add its repo there.

Then set two secrets for each environment that should resync. Production is enough:

- `HOMEWORK_APP_ID`: the app's ID, on its page
- `HOMEWORK_APP_PRIVATE_KEY`: a private key you generate there, the whole file

Without both, there's no Resync on the page and the route answers 404.

## On your own computer

```bash
pnpm homework:repo
```

It makes a practice repo in `.local/homework-repo` from the examples, and prints three settings for `.dev.vars`. Start the site again, change a file in
that folder, and press **Resync** as an instructor. It runs the same check first, so the first time takes a moment. `HOMEWORK_GITHUB_URL` only takes an
address on this computer.
