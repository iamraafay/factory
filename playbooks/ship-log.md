# Playbook: ship log (last mile)

Verified work becomes a dated entry and a public post. If it isn't logged, it didn't ship.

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

## X post
> Draft post, ready to paste.
```

## Steps

1. Collect the merged PRs and releases from the day.
2. For each, confirm the gate passed and proof exists. Link the proof.
3. Write 1–3 bullets per item. Facts, links, numbers. No adjectives.
4. Add what you learned. If nothing, say so.
5. Add the single next step.
6. Draft the X post (below). The owner posts it.
7. Update the project table in the README and the status in the idea file.

## X post shape

- **Line 1:** the result, in plain words.
- **Line 2:** how it's verified or what's interesting.
- **Media:** a 15–30s clip or one screenshot of the real thing running.
- **Link:** the repo or the day's entry.
- Keep it under 280 characters if possible; use a thread only for a real walkthrough.

## Rules

- Show the real output, not a mockup.
- Report failures too: a gate catching a bug is a good demo.
- One entry per day, even if short. Consistency is the point.
- Never name private repos or include credentials; check before committing.
