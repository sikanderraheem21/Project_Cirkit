---
name: finish-step
description: Close out a finished piece of Cirkit work - verify, update the requirements tracker and docs, then commit and push to main in the team's style. Use when the user says to commit, push, ship or wrap up a step.
---

# Finish a step

Only commit or push when the user has asked for it.

1. **Verify.** Run the `verify` skill. Do not commit on a failure unless the user says to.
2. **Tracker.** In `docs/requirements.md`, update the Status and Notes of every requirement the work
   touched, and the "Last checked" line. A new requirement gets the next free id in its area. In
   `CLAUDE.md`, remove your line from "Who is on what" and add any decision made along the way.
3. **Docs that drift.** Update only what the change made wrong: commands and layout in `README.md`, stack
   notes and the milestone line in `CLAUDE.md`, a new folder in `docs/structure.md`, a new env var in
   `.env.example`.
4. **Commit.** Stage the files by name (never `git add -A`; never `.env`). One step, one commit:

   ```
   M<milestone> step <n>: <what now works>
   ```

   Work outside a milestone uses a plain subject (`Docs: …`, `Fix: …`). No `Co-Authored-By` line.

5. **Push.** `git fetch origin`, fast-forward onto `origin/main`, then `git push origin main`. The team
   pushes straight to main during the hackathon; no branch or pull request unless asked. Never force-push.
   If main moved and it is not a clean fast-forward or rebase, stop and say so.
6. **Report** in a few lines: the commit, what was verified, what was not run, and anything risky.
