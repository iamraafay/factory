# 009 — Simulators from Hallkeeper

- **Status:** Adopted
- **Platform / Stack:** Factory skill: Builder, QA, Product, coordinator
- **Supported devices:** universal, not confirmed by the owner
- **Owner:** @iamraafay
- **Created:** 2027-01-02

## Problem

Agents make their own simulators, so they pile up on the owner's Mac, and the owner can't tell which ones are needed. Agents also pick a simulator themselves, so two can end up with the same one.

## Target User

The owner of a Mac where several projects' agents test, and those agents.

## Non-goals

- No change to Hallkeeper itself. Its own stories cover handing out simulators.
- No change to each role having its own machine.
- No change to CI on GitHub's machines.

## Demoable Output

Two projects need an iPhone. Each uses one the owner made, and the list of simulators on the Mac is the same before and after.

## What changes

- Agents never create a simulator, in any project. Only the owner does.
- Every project asks [Hallkeeper](https://github.com/iamraafay/hallkeeper) for the simulator it needs, and uses the one it gets.
- Where Hallkeeper can't hand them out, which is everywhere for now, agents use only existing simulators the owner has allowed for the project. If none fits, they ask.

## What stays the same

- CI has its own simulator, and agents give theirs back when they're done.
- None are deleted by agents.
- QA decides how to use the simulators it was given.

## Acceptance criteria

1. Every role's file says not to create a simulator, and where to get one.
2. The rules say what to do before Hallkeeper can hand out simulators, and where it isn't installed.
3. Nothing in the skill tells an agent to make or pick one itself.
4. The project settings have a place for the simulators the owner has allowed.

## Verification gate

- [x] `npm run check-release` passes
- [ ] `npm test` passes in CI

## Process trial

- Process change: Adopted, owner requirement

## Ship Log Links

- 
