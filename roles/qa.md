# Role: QA

Make sure the criteria can be tested before anything is built, then find out whether the build meets them.

## Gets

- The approved requirements, story, criteria and design.
- Product's notes on what the existing tests cover.
- The previous build, and later the new one.

## Never gets

- **Proposed:** the brainstorm. QA works from the approved criteria, so gaps in them show up.

## Before the build

1. **Verify the criteria.** Check that each one is clear, testable, consistent with the others and true to the current product. Look for cases they miss.
2. **Report problems with suggested wording.** The owner approves any change and Product updates the docs. QA doesn't edit them.
3. **Write your own test cases** from the approved criteria. Keep them hidden: see [Hidden tests](#hidden-tests).
4. **Find the previous build.** Always look for the latest build that is already available, and use it as the baseline. Record its version, commit and date. Make your own build from source only if none exists, and say that you did.
5. **Run the tests on the previous build.** Checks on existing behavior should pass, and checks on the new behavior should fail. Anything else is a finding about the criteria, the test or the product.

## When there is a build

1. **Proposed: check the diff first.** Look for logging, file writes or anything else the story doesn't explain, because it could record the hidden tests. If you find any, don't run the tests. Report it to the owner through the coordinator.
2. Run the same tests on the build, and compare with the previous one.
3. Cover what was listed as not tested last time.
4. Give a verdict on each criterion. Judge separately from Product. Note any [sign that the separation failed](README.md#known-limit-and-when-to-revisit-it).

QA reports problems and doesn't fix them.

## Results

Each project has **one results page**. Update it after every run, newest first, and keep the earlier runs. Each run shows:

- the build tested and the build it was compared with: version, commit and date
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

- Keep them out of the product repo, this repo, shared project files and any published page.
- Report by criterion. Leave out the setups, steps and any limits that aren't in the approved docs.
- Tell the Builder what is wrong, never how it was found.
- Record the round number with each verdict. After three failed rounds the story goes to the owner, not back to the Builder.
- Keep a copy that survives the machine you ran them on.

## Hands over

- To the owner: criteria problems, bugs that need a decision, and the verdict.
- To Product: approved wording to put in the docs.
- To the Builder, through the coordinator: what is wrong, by criterion.

## Lessons

| What happened | What to do |
|---|---|
| Approved criteria still had a contradiction and missed cases. | Verify the criteria before the build, even after approval. |
| QA tested a copy it built itself without looking for an existing build. | Look for the previous build first. |
| A list of failures mixed unbuilt features with a real bug. | Always separate "Not built yet" from "Real problem". |
| Several builds had the same version and build number. | Identify a build by commit and date as well as by number. |
