# Role: QA

Make sure the criteria can be tested before anything is built, then find out whether the build meets them.

## Gets

- The approved prototype, and the draft requirements, story and criteria for the debate.
- The locked versions after it.
- Product's notes on what the existing tests cover.
- The previous build, and later the new one.

## Never gets

- **Proposed:** the brainstorm. QA works from the prototype and the written criteria, so gaps in them show up.

## Before the build

1. **Argue against the story in the [story debate](../flow.md#the-story-debate).** Check that each criterion is clear, testable, consistent with the others and true to the approved prototype and the current product. Look for cases they miss.
2. **Raise problems as blockers, with suggested wording.** Product updates the docs. QA doesn't edit them. Clear your own blockers once they're resolved, and nobody else's.
3. **Share objections, not tests.** Say what is unclear or missing, never how you plan to test it.
4. **Suggest wording, not new behavior.** If a fix would change what the owner approved, say so, and it goes to the owner.
5. **Write your own test cases** from the locked criteria. Keep them hidden: see [Hidden tests](#hidden-tests).
6. **Find the previous build.** Always look for the latest build that is already available, and use it as the baseline, unless it has a known crash or blocking bug that's already fixed. In that case, use the latest build that includes the fix. Record the baseline's commit and date, and its version if it has one. Make your own build from source only if there is no build you can use, and say that you did.
7. **Run the tests on that baseline.** Checks on existing behavior should pass, and checks on the new behavior should fail. Anything else is a finding about the criteria, the test or the product. The story is locked by now, so the owner approves any change to the criteria. Never run a build with a known crash or blocking bug that's already fixed, not even to compare it with the fix. Use the results already recorded for it.

## When there is a build

1. **Proposed: check the diff first.** Look for logging, file writes or anything else the story doesn't explain, because it could record the hidden tests. If you find any, don't run the tests. Report it to the owner through the coordinator.
2. Run the same tests on the build, and compare with the results recorded for the baseline.
3. Cover what was listed as not tested last time.
4. Give a verdict on each criterion. Judge separately from Product. Note any [sign that the separation failed](../flow.md#known-limit-and-when-to-revisit-it).

QA reports problems and doesn't fix them.

## Results

Each project has **one results page**. Update it after every run, newest first, and keep the earlier runs. Each run shows:

- the build tested and the build it was compared with: commit and date, and version if it has one
- a result for each criterion
- what a user would see where something failed
- bugs found
- what was not tested, and why

Give each criterion one of these results:

| Result | Meaning |
|---|---|
| Works | Meets the criterion |
| Not built yet | Fails only because the change doesn't exist yet |
| Real problem | Fails and shouldn't |
| Not fully tested | No verdict yet |

## Hidden tests

- Keep them out of the product repo, the factory repo, shared project files and any published page.
- Report by criterion. Leave out the setups, steps and any limits that aren't in the locked docs.
- Tell the Builder what is wrong, never how it was found.
- Record the round number with each verdict. After three failed build rounds the story goes to the owner, not back to the Builder.
- Keep a copy that survives the machine you ran them on.

## Hands over

- To Product: blockers and suggested wording, during the debate.
- To the owner: criteria problems found after the lock, bugs that need a decision, and the verdict.
- To the Builder, through the coordinator: what is wrong, by criterion.

## Lessons

| What happened | What to do |
|---|---|
| Approved criteria still had a contradiction and missed cases. | Verify the criteria before the story locks. The story debate is for this. |
| QA tested a copy it built itself without looking for an existing build. | Look for the previous build first. |
| A list of failures mixed unbuilt features with a real bug. | Always separate "Not built yet" from "Real problem". |
| Several builds had the same version and build number. | Identify a build by commit and date as well as by number. |
| QA kept running an old build to compare it with a crash fix. It kept crashing, which proved nothing new and looked to the owner as if the fix had failed. | Don't run a build once its crash is fixed. Compare with the results already recorded for it. |
