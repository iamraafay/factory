# 001 — Factory journey begins

Status: DRAFT. Not posted anywhere.

Thread (X), 5 posts:

**1/**
I'm building a software engineering factory in public.

Not "prompt an app and show the result." The repeatable loop that specs, builds, verifies, and ships software with agents, every day.

Repo, specs, and playbooks are open: https://github.com/iamraafay/factory

**2/**
The loop: one coordinator, isolated cloud workers, a hard verification gate before merge, then every correction I make to an agent gets encoded as a check so it doesn't happen twice.

Rule zero: fix the loop before you automate it.

**3/**
Idea #001 is the Holdout Verify Runner.

When an agent writes the code and the tests, it can make CI green by cheating: weaker assertions, mocks, hardcoded outputs. So the acceptance scenarios live somewhere the agent can't read, and run black-box against the real build on every PR.

**4/**
The PR only gets observable failures: "created an item, reloaded, it's gone." Never the scenario source.

I'm starting here because every other project in the factory needs a gate the agent can't game. Spec: https://github.com/iamraafay/factory/blob/main/ideas/001-holdout-verify-runner.md

**5/**
Carry, my puzzle game, is part of this. It's a real product, so it'll run through the factory and show where the loop breaks.

I'll post the ship log as I go, including the parts that don't work yet.
