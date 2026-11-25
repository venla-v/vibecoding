# Claude Code usage comparison: SKILLESS vs SKILLFULL vs MULTIPLESKILLS vs MAXSKILLS

Source: `usage_of_four_models.md` (generated 2026-11-25 14:32). The `vibecoding` project is renamed **MAXSKILLS** here.

All four projects follow the same pattern: one long main session that hands most of the work to a chain of subagents.

## Summary

| Project | Main sessions | Subagents | Active h | Wall h | Input | Output | Cache read | Cache write | Total tokens |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| SKILLESS | 2 | 22 | 2.46 | 19.89 | 1,480 | 871,289 | 65,464,168 | 3,055,820 | **69.4 M** |
| SKILLFULL | 3 | 26 | 3.05 | 3.91 | 2,154 | 1,097,642 | 108,955,256 | 3,874,754 | **113.9 M** |
| MULTIPLESKILLS | 3 | 23 | 2.45 | 2.45 | 1,382 | 636,418 | 55,699,890 | 2,619,287 | **59.0 M** |
| MAXSKILLS | 5 | 32 | 3.86 | 4.72 | 2,158 | 954,916 | 111,285,195 | 4,843,759 | **117.1 M** |
| **All four** | 13 | 103 | 11.82 | 30.97 | 7,174 | 3,560,265 | 341,404,509 | 14,393,620 | **359.4 M** |

Active hours count main sessions only and skip gaps over 30 minutes; subagents run inside them.

## Efficiency and how the work was split

| Project | Tokens / active h | Output / active h | Subagent share of tokens | Subagent share of output | Avg tokens / subagent | Avg output / subagent | Cache-read share |
|---|--:|--:|--:|--:|--:|--:|--:|
| SKILLESS | 28.2 M | 354 k | 91.2 % | 95.2 % | 2.88 M | 37.7 k | 94.3 % |
| SKILLFULL | 37.4 M | 360 k | 87.1 % | 92.1 % | 3.82 M | 38.9 k | 95.6 % |
| MULTIPLESKILLS | 24.1 M | 260 k | 81.4 % | 89.8 % | 2.09 M | 24.9 k | 94.5 % |
| MAXSKILLS | 30.3 M | 247 k | 63.8 % | 78.4 % | 2.33 M | 23.4 k | 95.0 % |

## The main run in each project

Each project also had short side sessions, so this table counts only the main session plus its subagents.

| Project | Main run | Active h | Tokens (main + subagents) |
|---|---|--:|--:|
| SKILLESS | 11-17 18:39 → (left open) | 2.45 | 69.3 M |
| SKILLFULL | 11-18 22:11 → 02:00 | 2.96 | 113.5 M |
| MULTIPLESKILLS | 11-19 10:36 → 13:00 | 2.41 | 58.8 M |
| MAXSKILLS | 11-24 13:49 → 17:45 | 3.08 | 96.4 M |

## What stands out

- **MULTIPLESKILLS was the cheapest and fastest.** It used about 59 M tokens in 2.4 hours, roughly half of SKILLFULL. Its subagents were also the leanest, at about 2.1 M tokens each.
- **SKILLFULL was the most expensive per subagent.** Each subagent used about 3.8 M tokens on average, and the project burned the most tokens per active hour (37 M).
- **More skills didn't cost more in a straight line.** In the main runs, MULTIPLESKILLS used 59 M tokens, SKILLESS 69 M, MAXSKILLS 96 M and SKILLFULL 113 M. That matches neither "more skills cost more" nor "more skills cost less". Without knowing what each run produced, these numbers can't tell you which setup worked best.
- **The main session did more of the work itself as skills were added.** The subagents' share of all tokens fell steadily: 91 % → 87 % → 81 % → 64 %. In MAXSKILLS the main session did a large part of the work directly.
- **About 21 M of MAXSKILLS's 117 M tokens came before the main run.** That morning (09:07–10:41, plus 13:40) there were four sessions with no subagents, using about 20.7 M tokens. Without them, MAXSKILLS's main run (96 M) sits between SKILLESS and SKILLFULL.
- **SKILLESS's 19.9-hour wall time is misleading.** The session was left open overnight (11-17 18:39 → 11-18 14:32), but its last subagent finished at 21:00. The real work took about 2.5 hours, the same as the others.
- **Subagents mostly ran one after another, not in parallel.** At most 2–4 started in the same minute. SKILLESS and MULTIPLESKILLS had the most parallel bursts, including two 30+ minute subagents that MULTIPLESKILLS started together at 11:22.
- **"Total tokens" overstates the real work.** About 95 % of all tokens are cache reads, and only about 1 % are output. Each subagent re-reads its context on every turn, which drives the total up. Cache reads are billed far below fresh input, so to compare cost, compare output and cache writes rather than totals.
- **Five sessions were false starts.** SKILLESS, SKILLFULL and MULTIPLESKILLS each began with one or two tiny or empty sessions (0–285 k tokens). That suggests a restart or setup step before the real run.
- **SKILLFULL ran at night** (22:11–02:00). The other three ran in the daytime.

The report doesn't say which model each session used, so these figures can't be turned into a cost estimate.
