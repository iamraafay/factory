# Playbook: ship log (last mile)

Optional: a project turns this on in its [settings](../SKILL.md#project-settings). Verified work becomes a dated entry and, if the project also posts in public, a draft post.

## What triggers an entry

- A PR merged after passing its gate.
- A demo that was verified live.
- A shift-left guard that landed.
- A published repo, release, or deploy.

Do not log unverified work, private repos, or anything containing secrets. Public facts only.

## File format

One file per day: `shiplog/YYYY-MM-DD.md`. Append to it if the day already has one.

```markdown
# YYYY-MM-DD — Day N

## Shipped
- What shipped, with link. How it was verified.

## Learned
- What slipped through, and the guard that now blocks it (see shift-left).

## Next
- The one to three things next.

## Post (only if the project posts in public)
> Draft post, ready to paste.
```

## Steps

1. Collect the merged PRs and releases from the day.
2. For each, confirm the gate passed and proof exists. Link the proof.
3. Write 1–3 bullets per item. Facts, links, numbers. No adjectives.
4. Add what you learned. If nothing, say so.
5. Add the single next step.
6. If the project posts in public, draft the post (below). The owner posts it.
7. Have the coordinator update the status in the [tracker](../flow.md#the-tracker) and the story file, and in any project list the README keeps.

## Post shape

- **Line 1:** the result, in plain words.
- **Line 2:** how it's verified or what's interesting.
- **Media:** a 15–30s clip or one screenshot of the real thing running.
- **Link:** the repo or the day's entry.
- Keep it short enough for where it will be posted.

## Rules

- Show the real output, not a mockup.
- Report failures too: a gate catching a bug is a good demo.
- One entry per day, even if short. Consistency is the point.
- Never name private repos or include credentials; check before committing.
- When you commit a ship log entry, follow [commit attribution](../flow.md#commit-attribution).
