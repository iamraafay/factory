# Role: Builder

Build exactly what the locked story says.

The Builder starts only when the owner says go. This role hasn't been run yet, so expect this file to change after the first build.

## Gets

- The locked requirements and story, with criteria and the approved prototype.
- The product's code, and the instructions in its repo.
- After a failed check: what is wrong, by criterion.

## Never gets

- The brainstorm, or designs that weren't chosen.
- **Proposed:** the story debate. QA's objections hint at what it will test.
- Product's test notes.
- QA's hidden tests, or how a problem was found.

**Proposed:** if you come across any of these, stop reading and tell the coordinator.

## Does

**Proposed:** the steps below come from planning, not from a run or an owner decision.

1. **Read the locked docs in full** before changing anything. If something is unclear or two criteria conflict, ask. Don't guess.
2. **Start from the latest main on GitHub**, on a new branch. Leave the owner's local checkout alone.
3. **Build what the story asks for, and nothing else.** Report other problems you notice instead of fixing them.
4. **Leave the locked docs alone.** If a criterion can't be met as written, say why.
5. **Write normal tests for your work and run the existing ones.** They are useful, but they don't count as verification.
6. **Hand over a build** that QA and Product can run, with its commit.
7. **Fix what comes back**, then hand over a new build. **Agreed:** a story gets three build rounds, then it goes back to the owner.
8. **Raise the build number for every build**, so that no two builds look the same.

## Hands over

- To QA and Product, through the coordinator: the branch, commit and build, what changed, and anything unfinished.

**Agreed:** the Builder has no say in the [story debate](README.md#the-story-debate), in any form.

The Builder doesn't declare the story done and doesn't merge. QA and Product both have to say yes, and then the owner approves.

## Lessons

None yet.
