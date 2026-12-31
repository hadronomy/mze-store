# Iteration speed comes first before launch

The store has no Shoppers yet. Until it does, a fast loop is worth more than a
control that protects production. This decision names the controls that wait for
the launch, so that nobody has to find them again.

## Decision

### Docker runs PostgreSQL and Redis, and `mze` turns durability off

`mze` starts PostgreSQL with `fsync`, `synchronous_commit` and `full_page_writes`
off. A development database can be built again from its migrations, so it does not
have to survive a power cut. `docker compose up` alone keeps durability on,
because `docker-compose.yml` also describes the complete stack.

### `mze test` runs the Medusa tests in three processes

Each process has its own Redis database. Medusa already gives each test file its
own PostgreSQL database. The workspace tests run first: together they would fight
for the processors, finish no sooner, and exceed the time limits of the live tests.

One Mac with an M-series processor gave these times:

| Work                          | Before | After |
| ----------------------------- | -----: | ----: |
| Medusa tests, one process     |  141 s |  26 s |
| Medusa tests, three processes |      - |  11 s |
| `mze test`, packages in cache |      - |  24 s |

### PostgreSQL is version 19 everywhere

Compose, CI and the release use the same image. The volume of version 18 stays on
disk, and version 19 starts an empty database beside it. Run the migrations again.

### A pull request answers in minutes

These controls do not run for a pull request:

| Control                              | Where it runs now           |
| ------------------------------------ | --------------------------- |
| Image smoke tests, budgets and scans | Each push to `main`         |
| Image reproducibility                | Each Monday, and on request |
| The `mze` live tests on macOS        | Nowhere                     |

The types, the lint rules, all tests, the Compose smoke test, CodeQL and the
dependency review still run for each pull request.

**Before the launch, run the image controls for pull requests again.** Until then,
a push to `main` can fail on an image that its pull request did not test. The
release does not publish that image.

## Considered options

**PGlite.** Medusa cannot use it. PGlite has one session, and its socket server
gives that session to one connection until the transaction ends. A Medusa
migration opens a transaction on one connection to hold an advisory lock, and
migrates on a second connection before the first one commits. Each waits for the
other. Without that lock the module migrations pass, but the workflow in
`001-spanish-territory.ts` stops in the same way. An application with one
connection, or with short transactions, does not meet this problem.

**PostgreSQL and Redis from mise, without containers.** The Medusa tests took 26
seconds, the same as Docker with durability off. It starts faster, but it adds a
second way to run each service, and Windows has no Redis.
