# Phase 2, Step 3: seed data, reset, and the destructive-command guard

**Status: plan only, awaiting approval. No Step 3 code has been written.**

Steps 1 and 2 are committed: a local Postgres 18 in Docker with a dev-stamped
`campground_dev` database, and numbered SQL migrations with a small runner
(`sites` and `reservations`, with an exclusion constraint that prevents
overlapping stays). Step 3 adds sample data and two commands that erase data, so
most of the plan is about making them hard to point at the wrong database.

## What each command erases (`campground_dev` only)

- **`db:seed`** runs `TRUNCATE sites, reservations RESTART IDENTITY` (no
  `CASCADE`), then inserts the sample data (8 sites, 6 reservations) from
  `db/seed.sql`, all in one transaction.
  - Without `CASCADE`, Postgres refuses if any other table references these two,
    instead of silently emptying it. The seed then stops and changes nothing.
  - `db/seed.sql` contains only `INSERT`s, so running it by hand cannot erase
    anything.
- **`db:reset`** runs `DROP SCHEMA public CASCADE`, recreates `public`, runs the
  migrations and inserts the seed data, all in **one transaction**. It does not
  touch the dev stamp, `campground_test`, the `postgres` database or the Docker
  volume.

## Warnings

- **Seed:** deletes ALL rows in `sites` and `reservations` (with current counts,
  including rows added by hand) and replaces them with sample data. No other
  table is touched.
- **Reset:** drops `public` and **can also remove objects outside `public` that
  depend on it**. It prints a known-contents list (tables with row counts, views,
  installed extensions) labelled **not exhaustive**: functions, types, sequences
  and dependents elsewhere are not listed.
- **Reset only:** you must type exactly `campground_dev`. It refuses if stdin is
  not a terminal, and there is no `--yes` flag.

## The guard: one connection, strict parsing

1. Parse `DATABASE_URL` ourselves. Refuse any `?query` or `#fragment`; require an
   explicit loopback host, port, user, password and the database name
   `campground_dev`; refuse if `NODE_ENV=production`; refuse if any `PG*`
   environment variable is set.
2. Build the `pg` client from **explicit fields only**, never from the connection
   string. `pg` lets URL parameters such as `?host=` and `?options=` override the
   visible URL, and falls back to `PG*` variables for empty fields.
3. Connect once and take the shared migration advisory lock, so a concurrent
   `db:migrate`, `db:seed` or `db:reset` fails fast.
4. Check facts about **this** connection: the database and user; the server
   address is loopback or private; the dev stamp, read from the **catalog** (not a
   session setting, which can be faked); Docker is running, the `db` container's
   published port equals the URL's port, and the cluster ID
   (`pg_control_system().system_identifier`) matches the one from
   `docker compose exec`. If `docker` cannot run, **refuse**.
5. Return a guarded client that only the guard module can create. The `db:seed`
   and `db:reset` entry points accept nothing else.

These are **safeguards, not proof of identity**: someone with catalog write access
can forge the stamp, a physical copy of the cluster shares its ID, and the address
check only rules out public IPs.

## "Other schemas" refusal: a tripwire, not a dependency check

Reset refuses if any schema other than `public` (ignoring `pg_*` and
`information_schema`) contains a relation, function or user-defined type.

It can **miss**: objects that belong to no schema but may depend on `public`
(publications, event triggers, casts, operators, default privileges, extension
memberships); an empty schema something depends on; objects created after the
check and before the drop (the lock only stops our own scripts); and anything in
`public` beyond the known-contents list.

## Reset order

Parse, then connect, lock, run the guard checks, snapshot (table names and row
counts), show the warning and the type-to-confirm prompt, `BEGIN`, print
`transaction_timestamp()`, drop and recreate the schema, run the migrations
(the runner gets a mode where the caller owns the transaction), insert the seed
data, then `COMMIT`.

## What the scripts may claim after a failure

| Situation                                                                                            | The script says                                                                                                                                                                                   | It must not say                                                                                       |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| A step before `COMMIT` fails, the server acknowledges `ROLLBACK`, and a re-read matches the snapshot | "Rolled back (confirmed by the server). Verified: same tables and row counts as before." This covers names and counts only.                                                                       | "Database unchanged" in any stronger sense                                                            |
| The connection dies before `COMMIT` was sent, or `ROLLBACK` cannot be confirmed                      | "No COMMIT was sent, so this cannot have committed. The server may take time to notice the lost session and roll it back, and may hold locks until then. I have not verified the database state." | That the rollback has happened or that the database is verified unchanged                             |
| `COMMIT` returns success                                                                             | "Committed."                                                                                                                                                                                      |                                                                                                       |
| `COMMIT` itself fails in any way (any SQLSTATE, or none)                                             | "Outcome unknown." No retry, no guessing.                                                                                                                                                         | That a SQLSTATE proves a rollback: shutdown errors (class 57) and proxies can produce them mid-commit |

Read-only inspection steps it prints (via `npm run db:psql`):

```sql
SELECT pid, state, xact_start, left(query, 60) AS query
FROM pg_stat_activity WHERE datname = 'campground_dev' AND pid <> pg_backend_pid();
SELECT version, name, applied_at FROM schema_migrations ORDER BY version;
SELECT count(*) FROM sites;
SELECT count(*) FROM reservations;
```

If the `applied_at` values equal the transaction timestamp printed before
`COMMIT`, that is **evidence** the reset committed. A missing `schema_migrations`
table, or older timestamps with your earlier data, is evidence it did not. **Row
counts are inspection data only**: they do not show whether anything committed or
that rows match the sample data. If still unsure, change nothing destructive until
you have inspected. Re-running reset after a successful commit erases everything
created since.

`db:seed` uses the same classification; after an uncertain seed outcome the
printed steps also list `id, name` for sites and the reservations to compare by
eye with `db/seed.sql`, again as evidence only.

## Tests

- **Unit table, no database:** every refusal on its own (remote host, wrong name,
  `production`, look-alike hostnames, `?host=`, `?options=`, any query string, set
  `PG*` variables, missing port or password, public server address, missing stamp,
  objects in other schemas) and the three-way outcome classification.
- **Real container:** the guard passes (proves compatibility with this machine and
  Docker setup only).
- **Look-alike database** (a throwaway memory-backed container on
  `127.0.0.1:5433` with a database also named `campground_dev`, removed
  afterwards): refused without the stamp (on stamp, port and cluster ID), and still
  refused with the stamp copied in (on port and cluster ID). This shows the stamp
  alone is forgeable. It does not detect a physical clone of our cluster.
- **Connection-parameter traps:** first show the danger with raw `pg`, then show
  the guard refusing the same inputs.
- **Docker unavailable:** the commands refuse.
- **Non-interactive reset:** refuses with nothing changed. The typed confirmation
  can only be exercised by a person at a terminal.
- **Seed without `CASCADE`:** refuses when an unrelated table references `sites`.
- **Atomicity against a disposable database, not `campground_dev`:** a throwaway
  container and a scratch script run the inner reset steps with a broken migration
  and with a broken seed; the old schema and a probe row must survive. Permanent
  automated versions run in Step 4 on `campground_test`.

## Test database (built in Step 4)

`campground_test`, with a hard-coded name and the same strict parsing. Connect to
the maintenance database on **one** connection, verify loopback, the Docker checks
and that `campground_dev` carries its dev stamp, then on that same connection drop
and create `campground_test` and stamp it `local-test`. The dev scripts accept only
`campground_dev`, test setup accepts only `campground_test`, and `db:seed` and
`db:reset` never touch the test database.

## Files

New: `scripts/db-guard.ts` and tests, `scripts/seed.ts`, `scripts/reset.ts`,
`db/seed.sql`. Changed: `scripts/migrate.ts` (caller-owns-transaction mode,
exported lock key) and `package.json` (`db:seed`, `db:reset`). Also in this step:
availability SQL by hand in `psql` and reading `EXPLAIN` output; no test requires
an index scan.
