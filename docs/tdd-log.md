# TDD log

This log is built from the Git history (`git log`, 39 commits). The project followed **Red → Green → Refactor** in small steps: write one failing test, commit it, make it pass, commit again. Most behaviours below appear as a `test:` commit followed by a `feat:` commit. The log also records where that pattern was *not* followed, because a commit message cannot show more than what the history shows.

- **Authors.** 20 commits were made under Avantika's Git identity (`avantikagurav-coder`) and 19 under `Codex`. All 39 carry a `Co-authored-by: ChatGPT` trailer.
- **Test counts.** The nine-test baseline in the original handoff has grown. The latest run is **31 backend tests + 3 frontend tests, all passing** (see [`test-report.txt`](test-report.txt)).
- **Not in this log.** The work after 11 Dec (coming-soon previews, posters, banner overrides, IST showtime window, the spotlight carousel) is not committed yet. Its tests (`test_previews.py`, `frontend/tests/screenings.test.mjs`) exist in the working tree but have no Red/Green commits to cite.

## Cycles in order

| # | Behaviour | Red (test) | Green (feature) | Who |
|---|---|---|---|---|
| 1 | Register a customer, hashed password, `201` | `170e51e` | `231e55e` | Avantika |
| 2 | Duplicate registration returns `409`, one account kept | `f74b805` | `c43033a` | Avantika |
| 3 | Login issues a signed JWT | — (see note A) | `846ecd9` | Avantika |
| 4 | Listing events needs a valid bearer token | `22e3331` | `57f148d` | Avantika |
| 5 | A signed-in customer can list events | `69efd1e` | — (see note B) | Avantika |
| 6 | Only future screenings are listed, from PostgreSQL | `1d3a742` | `9010160` | Avantika |
| 7 | Customers cannot create screenings; admins only | `608705b` | `8e57ab7` | Avantika |
| 8 | Admin can create a screening | `6d44bc8` | — (see note B) | Avantika |
| 9 | Duplicate event code keeps the original screening | `1e53622` | — (see note B) | Avantika |
| 10 | Search by movie name | `2d1ada2` | `e5640c7` | Avantika |
| 11 | Search by venue alone | `40ce53b` | `1ec6894` | Avantika |
| 12 | Category, UTC date and price filters combined | `f73672c` | `8f5ef7c` | Codex |
| 13 | Book two tickets, persist the original price, subtract seats in one transaction | `44a57cf` | `ee95949` | Codex |
| 14 | Rejected quantities, started shows and two customers racing for the last seat | `f9f7426` | — (see note B) | Codex |
| 15 | Booking history is private to its owner and keeps its original total | `345f86b` | `253b31d` | Codex |
| 16 | Cancel once, owner only, before showtime; seats restored exactly once | `cd00086` | `5520b6d` | Codex |
| 17 | Admin adds seats | `356357c` | `445a307` | Codex |
| 18 | Edit a screening, keep inventory and history, protect unique codes | `5b77bf4` | `c47b865` | Codex |
| 19 | Delete only screenings with no booking history | `51a6eee` | `5cee99e` | Codex |
| 20 | Login returns the account role so the UI can show admin navigation | `2f74f03` | `4c5caae` | Codex |
| 21 | Admin account created by script with a hashed password | `c041823` | `d0c30f1` | Avantika |

### Frontend commits (no Red step)

| Commit | What | Who |
|---|---|---|
| `f2c96c3` | React screening and booking flows, with setup notes and screenshots | Codex |
| `16725e7` | Cinematic catalog redesign with per-screening Book buttons | Codex |

These were checked by a browser smoke test (recorded in `test-report.txt`), not by test-first commits.

## Notes

- **A. Login (`846ecd9`).** The history has no separate failing-test commit for the JWT. Do not describe this one as a clean Red → Green cycle.
- **B. Regression coverage.** Cycles 5, 8, 9 and 14 have no feature commit of their own, so the history cannot show them failing first. They are kept as regression coverage, not as proof of a Red step.
- **Concurrency.** The "two customers, one seat" test (cycle 14) exists because a successful booking response alone cannot show that inventory is correct. The test checks the saved values through a second database connection.
- **Refactoring.** The history has no commits labelled `refactor:`. Shared fixtures live in `backend/tests/conftest.py`, but when they were extracted is not recorded.
- **Error meanings used throughout.** `401` missing or invalid authentication, `403` role or ownership, `404` missing record, `409` conflict with current state, `422` invalid input.

## Regenerating the history

```bash
git log --reverse --format="%h | %an | %ad | %s" --date=short
```
