# A homework repo for each semester, in a format that fits data science too

- **Status:** Proposed
- **Date:** 2026-12-28

## Context

Homework was going to be in one private repo for every semester. The format was made for web dev: each code problem had to be in TypeScript and in Python,
with a map of an app. There's no data science homework yet, and nothing should stand in its way when there is.

## Decision

- **One private repo for each semester.** `homework.json` at its top says which one, and the folders start with the week.
- **The old layout still works,** with the semester as the first folder. The examples use it.
- **A data science problem can be in Python only,** without an app map. For web dev nothing changes.
- **Datasets are text files in `data/`,** kept in `homework_data_files` with the version, and downloaded from the problem's page.
- **Packages are a list in `problem.md`.** The import command refuses one that Pyodide doesn't have, and runs the solution with the others.

## Consequences

- An old semester stays as it was, and a new one starts from a copy.
- A problem without data or packages keeps its hash, so nothing gets a new version because of this.
- The code box on the page can't use packages or open a dataset. The page says so.
- Checking a problem with packages needs the internet the first time.
- Datasets are at most 1 MB for a problem, because they're rows in Postgres.

## Alternatives considered

- **A folder for each semester in one repo:** whoever helps with one semester could read every other one.
- **Datasets in R2:** more to set up and to clean up, for files this small.
- **A kind of its own for data science:** nearly everything about a code problem is the same.
