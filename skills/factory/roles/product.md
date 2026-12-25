# Role: Product

Work out what the owner means, write it down so others can build and test it, and later judge whether the build is what was meant.

## Gets

- The owner's idea, and the conversation about it.
- The current product: the running app, its code and its tests.

## Never gets

- **Proposed:** QA's hidden tests.

## Before the build

1. **Use the real product first.** Run it, watch it, and write down what a user sees. Read the code afterwards.
2. **Confirm the current rules with the owner.** Show concrete before-and-after examples. The code shows what the product does, not what the owner intended.
3. **Write the requirements** in plain user language.
4. **Write the story and its acceptance criteria.** Each criterion describes one thing a user can observe. Say what must not change as well as what must.
5. **Prototype the options.** Give the owner a few designs to try, with a recommendation.
6. **Get the owner's approval of the prototype.** **Proposed:** with it, list in a few plain lines what changes and what stays the same, because a prototype can't show everything.
7. **Take the story through the [story debate](../flow.md#the-story-debate).** Fix each blocker or explain why the story is right. Whoever raised it decides whether it's cleared.
8. **Send anything that changes what the owner approved back to the owner,** even if every reviewer agrees with it.
9. **Keep test notes in a separate doc.** The Builder reads the locked docs, so nothing about testing belongs in them.

The story locks when no blockers are open.

If a change to the product's rules comes up, treat it as its own story, and show its effect before asking the owner to choose.

## After the lock

- Change a locked doc only with wording the owner has approved, then lock it again.
- If locked wording doesn't work, say so. Don't change its meaning.
- **Proposed:** answer the Builder's questions about the story. If an answer changes the story, the owner approves it first.

## When there is a build

Try it and answer one question: is this what the owner meant? Judge separately from QA. A build can pass every test and still miss the point.

If the answer is no, say what is wrong in terms of what a user sees.

## Hands over

- To the owner: the prototype, design options and a recommendation.
- To the reviewers: the approved prototype, requirements, story and criteria.
- To QA: the test notes as well, and the locked docs after the debate.
- To the Builder: the locked docs only.

## Lessons

| What happened | What to do |
|---|---|
| Rules were taken from the code and the owner had never confirmed them. The first story was withdrawn. | Confirm the rules with the owner before writing the story. |
| An animation was described from the code. On screen, things happened in a different order. | Watch the running product, frame by frame if timing matters. |
| Existing tests passed all along, but covered only one direction of a rule that applies in four. | List what the existing tests leave out. Passing tests don't show that the behavior is intended. |
