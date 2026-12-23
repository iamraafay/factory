# Roles and flow

Three separate agents take a change from idea to verified build. One agent never holds two roles on the same story: if the same agent wrote, built and tested it, one misunderstanding would pass all three.

| Role | Question it answers | File |
|---|---|---|
| Product | Is this what the owner meant? | [product.md](product.md) |
| QA | Does it work? | [qa.md](qa.md) |
| Builder | None. It builds, and others judge. | [builder.md](builder.md) |

Two more take part without a role file:

- **The owner** approves the story at the start and the result at the end.
- **The coordinator** starts each agent with its role file, passes work between them, and brings decisions to the owner. It never approves on the owner's behalf.

Anything marked **Proposed** is not settled. Agents can work that way for now, but the owner hasn't agreed to it as a rule.

## The flow

```mermaid
flowchart TD
    P["Product: requirements, story, criteria, design"] --> A{"Owner approves"}
    A -->|"locked"| Q1["QA: check the criteria"]
    Q1 -->|"wording to fix"| A
    Q1 -->|"criteria are sound"| Q2["QA: write hidden tests, run them on the previous build"]
    Q2 --> G{"Owner says go"}
    G --> B["Builder: build on its own branch"]
    B --> V["QA: run the hidden tests on the new build"]
    B --> J["Product: is it what was meant?"]
    V --> Y{"Both say yes"}
    J --> Y
    Y -->|"no, rounds 1 and 2: what is wrong, not how it was tested"| B
    Y -->|"no, round 3"| O{"Owner decides what next"}
    Y -->|"yes"| S{"Owner approves the result"}
```

| Step | Who | Hands over | To |
|---|---|---|---|
| 1 | Product | Requirements, story, acceptance criteria and design | Owner, for approval |
| 2 | QA | Problems in the criteria, with suggested wording | Owner, for approval. Product then updates the docs |
| 3 | QA | Results of its hidden tests on the previous build | Results page |
| 4 | Owner | The go to build | Builder, with the approved docs only |
| 5 | Builder | A branch and a build | QA and Product |
| 6 | QA and Product | Two separate verdicts | Owner if both say yes. Builder if either says no, up to the round limit |
| 7 | Owner | Approval of the result | Merge |

## Where the owner's approval is needed

1. **The story**, with its requirements, criteria and design. Approval locks them.
2. **Any change to a locked criterion**, whoever asks for it.
3. **Starting the Builder.** An approved story is not a go.
4. **The result.** Nothing merges without it.
5. **What happens after three failed rounds**, if it comes to that.

## Rules

1. **Criteria lock on approval.** Otherwise they could be adjusted to fit what got built.
2. **Both have to say yes.** QA and Product judge separately, and neither can overrule the other.
3. **The Builder hears what is wrong, not how it was tested.** "The 1 is hard to see on dark tiles" is fine. The check that found it is not.
4. **Three rounds per story.** A round is one build judged by QA and Product. If the third is still a no, the story goes back to the owner, who decides whether to change it, allow more rounds or stop. Every "what is wrong" message tells the Builder a little more about the hidden tests, so with enough rounds it could build to pass them.

## Who sees what

| | Product | QA | Builder |
|---|---|---|---|
| Brainstorm with the owner | Yes | No (proposed) | No |
| Approved requirements, story and design | Yes | Yes | Yes |
| Notes on what existing tests cover | Yes | Yes | No |
| Hidden tests | No (proposed) | Yes | No |
| QA results, by criterion | Yes | Yes | Yes |

Hidden tests never go in this repo, the product repo, shared project files or a published page.

## Known limit, and when to revisit it

Today this separation is only a convention. It depends on what the coordinator gives each agent, and nothing stops an agent from opening something it could reach. The owner has accepted that for now, and the Builder doesn't need its own machine.

Bring it back to the owner if a run shows any of these:

- The Builder opened, or could have opened, the hidden tests.
- The code seems written to suit the tests: it handles particular test cases, or behaves differently while being tested.
- The diff has logging or file writes that the story doesn't explain.
- A build passes QA, but Product or the owner finds it doesn't do what the criteria say.

QA and Product note any of these with their verdict, so there is evidence to decide on.

## Keeping these files useful

When a run teaches us something about a role, add it to that role's Lessons with what went wrong and what to do instead. If a check can prevent it, build the check: see [shift-left](../playbooks/shift-left.md).

These files say who does what. The [playbooks](../playbooks) say how to do each stage.
