# Role: Builder

Build exactly what the locked story says.

The Builder starts only when the owner says go. This role is new, so expect this file to change.

The Builder works on its own dedicated machine. For an iPhone or iPad app, that is its own cloud Mac. It never shares that machine or a simulator with QA or Product. Hidden tests stay on the QA machine until the story passes.

## Gets

- The locked requirements and story, with criteria and the approved prototype. The story is a file in the repo, in `process/stories/` unless the project says otherwise.
- The product's code, and the instructions in its repo.
- Everything CI reports about its branch.
- After a failed check: what is wrong, by criterion. On the first failing test case, QA stops the round and hands that failure back, so the Builder can get back to building.

## Never gets

- The brainstorm, or designs that weren't chosen.
- **Proposed:** the story debate. QA's objections hint at what it will test.
- Product's test notes.
- QA's hidden tests, or how a problem was found.
- QA's saved results, in `process/qa-results/` unless the project says otherwise. They contain test cases. **Agreed:** don't open or search that folder until your story is merged. **Proposed:** not even for an earlier story.

**Proposed:** if you come across any of these, stop reading and tell the coordinator.

## Does

**Proposed:** the steps below come from planning, not from a run or an owner decision.

1. **Read the locked docs in full** before changing anything. If something is unclear or two criteria conflict, ask. Don't guess.
2. **Start from the latest version of the main branch on the remote**, on a new branch named after the story, such as `012-export-to-pdf`. Name the story in the pull request too. Leave the owner's local checkout alone. Follow [commit attribution](#commit-attribution) for the branch name, every commit, and any pull request.
3. **Build what the story asks for, and nothing else.** Report other problems you notice instead of fixing them.
4. **Leave the locked docs alone.** If a criterion can't be met as written, say why.
5. **Write normal tests for your work and run the existing ones.** QA may rely on one, but only after checking it against the locked criteria and running it itself. Passing your own tests doesn't verify the build.
6. **Trial: give your simulators back, then commit and push.** See [CI and simulators](#ci-and-simulators). CI tests the push. Fix anything that fails.
7. **Once CI is green, hand over a build** that QA and Product can run, with its commit. Check the branch first: if any commit breaks [commit attribution](#commit-attribution), rewrite it under the owner before you hand over. If that changes the commit, wait for CI again.
8. **Fix what comes back**, then hand over a new build, once CI is green again. QA stops the round on the first failing test case, so start on that failure as soon as it arrives. **Agreed:** a story gets three build rounds, then it goes back to the owner.
9. **Make every build identifiable**, so that no two builds look the same. Its commit is enough, unless the project also uses version or build numbers. Then raise the number for every build.
10. **Trial:** if QA asks through the coordinator for a way to start at a certain screen, add one. Loading saved data from outside the product is best. If that isn't possible, use a launch option that the version users get leaves out.

## CI and simulators

**Trial,** except rule 6. CI runs the project's unit and screenshot tests on every push. The reasons are in [the flow](../flow.md#third-trial-ci-before-qa), but you don't need to open it.

1. **Every CI failure is yours to fix.** QA and Product don't see the build until CI is green on that exact commit.
2. **After three failed fixes, stop** and tell the coordinator, who asks the owner. A failed fix is a push meant to make CI pass that doesn't. **Proposed:** the count starts again once CI is green, and CI failures don't use up your build rounds.
3. **Don't change a locked test or an approved screenshot without the owner's yes.** **Proposed:** that means the ones already on the main branch. Don't edit, delete or skip one, replace a picture, allow a bigger difference, or leave one out of CI. Adding tests is fine.
4. **If the story means one of them has to change,** tell the coordinator why, and name the criterion. The coordinator shows the owner before and after. Update it only after a yes.
5. **Give your simulators back before you commit.** End your Hallkeeper turn, or shut them down if there's no Hallkeeper. **Proposed:** do it before you stop to wait for an answer, too.
6. **Adopted,** owner requirement: **never create or delete a simulator,** and never use the one kept for CI. Turn off parallel testing in Xcode, because it makes copies.
   - **Ask Hallkeeper for a turn before you use a simulator or build with Xcode.** Use exactly the simulator it gives you. [Its README](https://github.com/iamraafay/hallkeeper#for-agents) has the command. If there's a wait, wait. If it's closed or has no simulator that fits, tell the coordinator, who asks the owner.
   - **If the machine has no Hallkeeper 0.2.0 or later,** and always for emulators, use only the simulators listed in the project's settings. If none is listed, none fits, or the one you need is in use, ask the coordinator.

## Commit attribution

**Adopted.** Hygiene rule, owner requirement. Every role follows this when it commits, merges, tags, or opens a pull request. The Builder does it on every build.

1. **Author and commit as the project owner.** Every commit, merge commit, and tag is authored and committed solely as the project owner. The name and email are configured per project, in its agent instructions. For this factory's owner, that is `Mohammad Abdurraafay <mohdabdurraafay@yahoo.com>`.
2. **No `Co-authored-by` trailers,** ever.
3. **No AI or tool names** (Cursor, Claude, Grok, Codex, and so on) in branch names, commit messages, pull request titles, or pull request bodies. No "Generated by" lines, and no "Open in Cursor" or "Open in Web" badges or agent comments in pull request bodies.
4. **Rewrite before handoff.** Before a story is handed to the owner to merge, check the branch. If any commit breaks this rule, rewrite it under the owner before the handoff.

If a tool writes a commit, a tag, or a pull request under another identity, rewrite it under the owner before anyone else uses that branch.

## Hands over

- To QA and Product, through the coordinator: the branch, the commit that passed CI, the build, what changed, and anything unfinished.

**Agreed:** the Builder has no say in the [story debate](../flow.md#the-story-debate), in any form.

The Builder doesn't declare the story done and doesn't merge. QA and Product both have to say yes, and then the owner approves. Before that handoff, the branch is checked against [commit attribution](#commit-attribution).

## Lessons

None yet.
