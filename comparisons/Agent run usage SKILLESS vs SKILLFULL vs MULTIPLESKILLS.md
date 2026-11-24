# Agent run usage: SKILLESS vs SKILLFULL vs MULTIPLESKILLS

Nov 23, 2026 · @v

## Summary

|  | SKILLESS | SKILLFULL | MULTIPLESKILLS |
| --- | --- | --- | --- |
| Date (UTC) | 17 Nov 2026 | 18 Nov 2026 | 19 Nov 2026 |
| Active run time (est.) | \~2.5 h | \~3.85 h | \~2.6 h |
| Run window (UTC) | 16:36 – 19:03 | 20:09 – \~00:00 | 08:25 – \~11:01 |
| Main session wall-clock | 19.88 h (incl. \~17.4 h idle) | 3.82 h | 2.41 h |
| Subagents spawned | 22 | 26 | 23 |
| Subagent time (summed) | 2.84 h | 3.40 h | 2.74 h |
| Input tokens | 1,480 | 2,154 | 1,382 |
| Output tokens | 871,289 | 1,097,642 | 636,418 |
| Cache read tokens | 65,464,168 | 108,955,256 | 55,699,890 |
| Cache write tokens | 3,055,820 | 3,874,754 | 2,619,287 |
| **Total tokens** | **69.4 M** | **113.9 M** | **59.0 M** |
| Output from subagents | 95% | 92% | 90% |

## Key takeaways

- **SKILLFULL was the most expensive run**: about 1.6× the total tokens of SKILLESS and 1.9× MULTIPLESKILLS, with the most output (1.10 M) and the longest active time (\~3.85 h).
- **MULTIPLESKILLS was the cheapest**: the fewest tokens of the three (59.0 M total, 0.64 M output), and almost as short as SKILLESS in time.
- **Subagents did most of the work** in every run, producing 90–95% of the output tokens. The main session mostly coordinated.
- **Cache reads are the biggest share of tokens** (over 94% in every run). They're much cheaper than fresh input or output, so compare output and cache-write tokens when judging the real workload.

## Per-run detail

**SKILLESS** (`/workspaces/SKILLESS`, 17 Nov). The main session `be5df938…` started at 16:39 UTC. A short setup session `964b937a…` ran at 16:36. Subagents ran 16:41–19:00, and the main session's last real activity was at 19:03 UTC. The main session shows 19.88 h of wall-clock time because it stayed open overnight. Its only later entries are a cancelled /effort command at 12:29 UTC on 18 Nov. The real working time was about 2.5 h (16:36–19:03).

**SKILLFULL** (`/workspaces/SKILLFULL`, 18 Nov). The main session `2399568c…` ran 20:11 to about 00:00 UTC (3.82 h). Two short sessions also count toward the tokens: `ec191a88…` at 13:18 (0.08 h, setup) and `d6bf62e1…` at 20:09. The 13:18 session is left out of the run time.

**MULTIPLESKILLS** (`/workspaces/MULTIPLESKILLS`, 19 Nov). The main session `5a03bb24…` ran 08:36 to about 11:01 UTC (2.41 h). There was a short setup session `7c63af6e…` at 08:25, plus one empty session with 0 tokens.

## How these numbers were made

- The source is Claude Code session transcripts (`.jsonl`) recovered from the dev container volumes `claude-code-config-*` and totalled per project. Main sessions and subagent transcripts are both included.
- The output listed every session twice (once per folder path). Each session is counted once here.
- **Active run time** runs from the first session start to the end of the main session or the last subagent, whichever is a better reflection of the work. For SKILLESS it ends at the main session's last real activity (19:03 UTC), and the next-day /effort entries are left out.
- **Subagent time** adds up each subagent's duration. Subagents often ran in parallel, so this can be longer than the run window.
- Times are in UTC. Helsinki time is UTC+2, so SKILLFULL ran on the evening of 18 Nov into the early hours of 19 Nov local time.
- Durations are wall-clock time from the transcripts, not model compute time. On a Max plan these tokens count against plan limits, not a bill.
