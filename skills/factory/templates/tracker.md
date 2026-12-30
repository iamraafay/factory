# Ideas

The tracker: every idea, request, story and decision, and where each one stands. Anyone can read it. During a story, only the coordinator edits it.

Never put hidden tests here, or hints about them, because the Builder may read this file.

**Statuses:** `idea` → `drafting` → `needs approval` → `locked` → `building` → `testing` → `merged` → `released`, or `parked` or `dropped`, with a reason.

A factory rule or process change uses `Trial` for the next 1 to 2 stories, then `Adopted` if its measure improved, or `dropped` with a note saying why. A hygiene rule the owner requires is recorded as `Adopted`, with the reason `owner requirement`. See [changing the factory](../playbooks/spec.md#changing-the-factory). When you commit the tracker, follow [commit attribution](../flow.md#commit-attribution).

## Waiting for the owner

Approvals and decisions only the owner can make. Remove a line once it's settled, and record the decision below.

| Since | What's needed | Story or idea |
|---|---|---|

## Stories

In build order.

| Story | Status | File | QA results | Pull request | Notes |
|---|---|---|---|---|---|

## Ideas

One line each, before there's a story. Move a line to Stories when its story is started.

| Idea | Status | Why | Added |
|---|---|---|---|

## Process trials

At most 1 to 2 process changes per story. A Trial lasts 1 to 2 stories.

| Rule | Problem | Measure | Trial stories | Status |
|---|---|---|---|---|

## Decisions

Newest first. Include ideas that were turned down, and why. Include process rules that were dropped, and why.

| Date | Decision | Why |
|---|---|---|
