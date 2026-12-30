# Roles and flow

Three separate agents take a change from idea to verified build. Each runs on its own dedicated machine. For an iPhone or iPad app, that is its own cloud Mac. Roles never share a machine or a simulator. One agent never holds two roles on the same story: if the same agent wrote, built and tested it, one misunderstanding would pass all three.

| Role | Question it answers | File |
|---|---|---|
| Product | Is this what the owner meant? | [product.md](roles/product.md) |
| QA | Does it work? | [qa.md](roles/qa.md) |
| Builder | None. It builds, and others judge. | [builder.md](roles/builder.md) |

Two more take part without a role file:

- **The owner** approves the prototype at the start and the result at the end.
- **The coordinator** starts each agent on its own machine with its role file, passes work between them, and brings decisions to the owner. It commits each locked story before the build starts. It also keeps [the tracker](#the-tracker) and [retires broken builds](#when-a-broken-build-is-fixed). It never approves on the owner's behalf, and never clears a blocker. Hidden tests stay on the QA machine until the story passes.

Anything marked **Proposed** is not settled. Agents can work that way for now, but the owner hasn't agreed to it as a rule.

Anything marked **Trial** is a process change on trial for the next 1 to 2 stories. Follow it during the trial. It becomes **Adopted** only if its measure improved. Otherwise it is dropped, with a note saying why. See [changing the factory](playbooks/spec.md#changing-the-factory).

The [story debate](#the-story-debate) is **Proposed**, and on trial until the owner decides whether it stays. Until then, the owner still approves any story that doesn't go through the debate before it locks.

## The flow

Ideas, stories and QA results are kept in the project's `process/` folder. [process.md](process.md) describes it in words, from idea to saved results.

```mermaid
flowchart TD
    P["Product: draft story, criteria, prototype"] --> A{"Owner approves the prototype"}
    A -->|"approved"| D["Story debate: reviewers raise blockers"]
    D -->|"open blockers, rounds 1 and 2"| F["Product: fix or answer"]
    F -->|"whoever raised it clears it or keeps it"| D
    D -->|"would change what was approved"| A
    D -->|"open blockers, round 3"| X{"Owner decides what next"}
    D -->|"no open blockers: locked"| L["Coordinator: commit the story"]
    L --> Q2["QA: write hidden tests, run them on the previous build"]
    Q2 --> G{"Owner says go"}
    G --> B["Builder: build on its own branch"]
    B --> V["QA: test thoroughly on the primary simulator"]
    B --> J["Product: is it what was meant?"]
    V --> Y{"Both say yes"}
    J --> Y
    Y -->|"first failing case, rounds 1 and 2: stop the round"| B
    Y -->|"no, round 3"| O{"Owner decides what next"}
    Y -->|"yes"| R["QA: save the results and test cases"]
    R --> S{"Owner approves the result"}
    S -->|"approved"| M["Merge"]
    M --> W["QA: full device sweep, follow-ups for device-specific bugs"]
```

| Step | Who | Hands over | To |
|---|---|---|---|
| 1 | Product | A prototype | Owner, for approval |
| 2 | Product | Requirements, story, acceptance criteria and the approved prototype | Reviewers, for the debate |
| 3 | Reviewers | Blockers, with suggested wording | Product, until none are open. Then the story locks, and the coordinator commits it to the main branch |
| 4 | QA | Results of its hidden tests on the previous build | Coordinator. They go in the results file later |
| 5 | Owner | The go to build | Builder, with the locked docs only |
| 6 | Builder | A branch and a build. Commits follow [commit attribution](#commit-attribution) | QA and Product, each on its own machine |
| 7 | QA and Product | Two separate verdicts. QA tests thoroughly on the primary simulator. On the first failing test case, QA stops the round and hands the failure back | Owner if both say yes, once QA has [saved the results and test cases](process.md#from-idea-to-verified). Builder if either says no, up to the round limit |
| 8 | Owner | Approval of the result. The coordinator checks the branch against [commit attribution](#commit-attribution) before this handoff | Merge |
| 9 | QA | Full device matrix on the merged build | Follow-ups for device-specific bugs. The owner decides what ships |

## The tracker

One file, `process/IDEAS.md` by default, lists every idea, request, story and decision, so the owner can see what is waiting for them and a new agent can see where things stand. It starts from [templates/tracker.md](templates/tracker.md), and the [project settings](SKILL.md#project-settings) say where it lives.

The coordinator:

1. **Reads it before starting any work.**
2. **Records each new request or decision when the owner makes it,** even if nothing is built yet. An idea gets its line before anyone writes a spec. Ideas that were turned down go under Decisions, with the reason.
3. **Updates the status at every step,** in the tracker and the spec together. The status line isn't part of a spec's locked wording.
4. **Keeps "Waiting for the owner" current.** Everything on the list of [approvals](#where-the-owners-approval-is-needed) goes there while it's open, and so does any question only the owner can answer.

During a story, only the coordinator edits the tracker, so agents working at the same time don't overwrite each other. Other agents report what should change. Keep it up to date on the main branch, following the project's rules for changing that branch, and leave it out of story branches. When the coordinator commits the tracker, follow [commit attribution](#commit-attribution).

The Builder may be able to open the tracker. Never put in hidden tests or hints about them, what was said in the story debate, or how a problem was found.

### Statuses

The tracker and the specs use the same ones:

| Status | Meaning |
|---|---|
| `idea` | Written down, with no spec yet |
| `drafting` | Product is writing the story, or it's in the story debate |
| `needs approval` | The owner has a prototype, or a change to one, to approve |
| `locked` | No open blockers. QA prepares its tests, and the owner decides when to build |
| `building` | The Builder is working on it, including fixes after a failed round |
| `testing` | QA and Product are judging a build, or the owner is deciding on the result |
| `merged` | On the main branch, but users can't get it yet. QA still runs the [full device sweep](roles/qa.md#two-phases) |
| `released` | Users can get it |
| `parked` | Not now. Say why |
| `dropped` | Not doing it. Say why |
| `Trial` | A factory rule on trial for the next 1 to 2 stories |
| `Adopted` | A Trial whose measure actually improved |

A story can move back. An approved prototype returns to `drafting` for the debate, and a failed build returns to `building`. A Trial that didn't improve its measure is `dropped`, with a note saying why.

## The story debate

Before a story locks, reviewers argue against it.

- **Agreed:** the Builder has no say in the debate, in any form. It doesn't review the story, and no other agent speaks for it.
- **Proposed:** QA is the only reviewer for the trial.

1. **It starts once the owner has approved the prototype.** Reviewers check the story against that prototype. If Product has misunderstood the owner, reviewers working from the same description could miss it, so the owner looks first.
2. **Whoever raises a blocker clears it.** Product fixes the story or explains why it's right, but can't dismiss a blocker. Otherwise it would be judging its own work.
3. **Reviewers can tighten the wording, not change what the product does.** Anything that would change what the owner approved goes back to the owner.
4. **QA shares its objections, not its tests.** "This criterion doesn't say what counts as easy to see" is fine. The test QA plans for it is not, because the Builder reads the story that comes out.
5. **Up to three rounds,** counted separately from the Builder's three.
6. **The story locks when no blockers are open.** The owner doesn't have to approve it again. The coordinator then commits it to the main branch, before any building starts.

These details fill gaps in the idea, and the owner hasn't been asked about them yet:

- **Proposed:** a blocker is a reason the story shouldn't lock as written: it contradicts itself, the prototype or the current product, misses a case, or can't be tested. Other comments are suggestions, and don't hold up the lock.
- **Proposed:** in a round, reviewers raise or keep their blockers, and Product answers each one.
- **Proposed:** if a blocker is still open in the third round, the story goes to the owner with both sides.
- **Proposed:** if it isn't clear whether a change is only wording, treat it as a change to what was approved.
- **Proposed:** the coordinator tells the owner when a story locks, and what changed in the debate.

## The nightly full run

**Agreed:** a pull request doesn't get a full test run. QA runs [the tests it could affect](roles/qa.md#which-tests-to-run), and every test runs overnight once enough has changed on the main branch.

1. **A script decides, not an agent,** so a quiet night uses no AI. [full-run-due.sh](scripts/full-run-due.sh) counts the lines added and removed since the last full run that passed. Small changes add up from night to night until they reach the limit. [Setting it up](test-runners.md#every-night) takes one scheduled job.
2. **Agreed:** the limit is 300 lines, not counting Markdown files. A project can [change it](SKILL.md#project-settings).
3. **Agreed:** a change to a shared path makes a full run due whatever its size. Shared paths are the code most features depend on, and any file QA couldn't match to a feature. The coordinator keeps the list in the scheduled job.
4. **The full run is scripted too.** Start an agent only if a test fails, and only if that failure hasn't been reported yet.
5. **If it fails,** QA finds which change caused it, by criterion. The coordinator adds it to the tracker and tells the owner. The changes keep counting until a full run passes, so it normally runs again the next night.
6. **Agreed:** every release gets a full run first, whatever the limit says. **Proposed:** nothing is released while a full run is failing, unless the owner accepts the problem.

The risk is that a change can break something its own tests don't cover, and that can stay on the main branch until the next full run.

## When a broken build is fixed

As soon as a fix for a crash or blocking bug is ready, the coordinator:

1. **Tells every agent to stop using the broken build,** and which build or commit has the fix. It doesn't tell the Builder how the problem was found.
2. **Removes the broken build** from simulators, from test devices the agents manage, and from temp folders. It keeps the recorded results, because QA compares with those. It leaves the owner's own devices alone.
3. **Gets the fix into every active story branch,** and tells QA and Product it's there, so they don't take it for an unexplained change. Any merge commit follows [commit attribution](#commit-attribution). Merging to the main branch still needs the owner's approval.

A previous build that works and only lacks the new change isn't broken. QA still runs its tests on it before the build starts.

## Where the owner's approval is needed

1. **The prototype.** The story debate can't start without it.
2. **Any change to what the owner approved**, before or after the lock.
3. **Any change to a locked criterion**, whoever asks for it.
4. **Starting the Builder.** A locked story is not a go.
5. **The result.** Nothing merges without it. Before this handoff, the coordinator checks the branch against [commit attribution](#commit-attribution).
6. **What happens after three failed rounds** with the Builder, or (proposed) in the story debate.

## First Trial: faster QA rounds

**Trial.** These five rules are the first process Trial. Follow them for the next 1 to 2 stories.

- **Problem:** one QA pass took about 3 hours. Every device was tested on every round, failures were held until the pass ended, and the Builder waited.
- **Measure:** a QA round goes from about 3 hours to under 1 hour.
- **Trial:** the next 1 to 2 stories.
- **Adopted** only if a QA round is under 1 hour on those stories. Otherwise drop the rules that didn't help, with a note saying why.

### Separate machines

**Trial:** Builder, QA and Product each run on their own dedicated machine. For an iPhone or iPad app, each gets its own cloud Mac. Roles never share a machine or a simulator. Hidden tests stay on the QA machine until the story passes.

The coordinator starts each role on its machine. It never copies hidden tests onto the Builder's machine or Product's machine.

### Two QA phases

**Trial:** while a story is being developed, including every build round, QA tests the story thoroughly on one primary device or simulator only.

**Trial:** once the story has been handed off and merged, QA verifies across the full device matrix: other iPhones, iPad, foldables, Split View, largest text sizes, VoiceOver, a Release build, and so on. Device-specific bugs from that sweep are acceptable as follow-ups. The owner decides what ships.

### Fail fast

**Trial:** on the first failing test case, QA stops the round right away and hands the failure back to the Builder, so the Builder can get back to building. It doesn't keep running the remaining cases. The wording is safe to share, with no hidden test details.

### Parallel runs

**Trial:** on its own machine, QA runs independent test cases on several simulators at once. Start with 2 to 3, and adjust if boots or screenshots hang. After the merge, the same applies to independent devices in the sweep. If a case fails, QA still stops the round on that first failure.

### Scoped re-checks

**Trial:** after a QA no, the re-check covers only what changed and what those changes touch. Full passes are for a story's first build and the post-merge device sweep.

## Rules

1. **Criteria lock before the build,** and the locked story is committed before it starts. Otherwise they could be adjusted to fit what got built.
2. **Both have to say yes.** QA and Product judge separately, and neither can overrule the other.
3. **The Builder hears what is wrong, not how it was tested.** "The 1 is hard to see on dark tiles" is fine. The check that found it is not.
4. **Three build rounds per story.** A round is one build judged by QA and Product. If the third is still a no, the story goes back to the owner, who decides whether to change it, allow more rounds or stop. Every "what is wrong" message tells the Builder a little more about the hidden tests, so with enough rounds it could build to pass them.
5. **The owner decides what ships.** Device-specific bugs found after the merge are follow-ups, unless the owner says otherwise.
6. **Commit attribution.** Every commit, merge, tag, and pull request follows [commit attribution](#commit-attribution).

## Commit attribution

**Adopted.** Hygiene rule, owner requirement. Every role follows this when it commits, merges, tags, or opens a pull request. The Builder does it on every build. The same rule is in [builder.md](roles/builder.md#commit-attribution), because the Builder reads only that file.

1. **Author and commit as the project owner.** Every commit, merge commit, and tag is authored and committed solely as the project owner. The name and email are configured per project, in its agent instructions. For this factory's owner, that is `Mohammad Abdurraafay <mohdabdurraafay@yahoo.com>`.
2. **No `Co-authored-by` trailers,** ever.
3. **No AI or tool names** (Cursor, Claude, Grok, Codex, and so on) in branch names, commit messages, pull request titles, or pull request bodies. No "Generated by" lines, and no "Open in Cursor" or "Open in Web" badges or agent comments in pull request bodies.
4. **Rewrite before handoff.** Before a story is handed to the owner to merge, check the branch. If any commit breaks this rule, rewrite it under the owner before the handoff.

Product and QA follow this whenever they commit. The coordinator follows it for tracker commits, merge commits, tags, and pull requests, and checks the branch before handing a story to the owner to merge.

## Who sees what

| | Product | QA | Builder |
|---|---|---|---|
| Brainstorm with the owner | Yes | No (proposed) | No |
| Approved prototype | Yes | Yes | Yes |
| Story debate | Yes | Yes | No (proposed) |
| Locked requirements, story and design | Yes | Yes | Yes |
| Tracker | Yes | Yes | Not needed, but safe to read |
| Notes on what existing tests cover | Yes | Yes | No |
| Hidden tests, before the story passes | No (proposed) | Yes | No |
| Saved results and test cases, in `process/qa-results/` | Yes | Yes | Not until its story is merged |
| QA results, by criterion | Yes | Yes | Yes |

Until the story passes, hidden tests stay on the QA machine. They don't go in the product repo, shared project files or a published page. After it passes, QA saves the test cases with the results: see [the process folder](process.md). They never go in the factory repo.

## Known limit, and when to revisit it

Until a story passes, separate machines keep the hidden tests off the Builder's machine and Product's machine. Isolation still depends on the coordinator actually starting each role on its own machine, and on hidden tests staying on the QA machine.

**Agreed:** after a story passes, its test cases are in the repository, and the Builder is told not to open them. That is an instruction, not a lock. A lock can be added if the Builder is ever found working to the tests.

Bring it back to the owner if a run shows any of these:

- Two roles shared a machine or a simulator.
- Hidden tests were on a machine other than QA's before the story passed.
- The Builder opened the hidden tests or `process/qa-results/`, or could have opened the tests before the story passed.
- The code seems written to suit the tests: it handles particular test cases, or behaves differently while being tested.
- The diff has logging or file writes that the story doesn't explain.
- A build passes QA, but Product or the owner finds it doesn't do what the criteria say.

QA and Product note any of these with their verdict, so there is evidence to decide on.

## Changing the factory

A new rule or process change goes through the [Ideas and spec process](playbooks/spec.md#changing-the-factory). It states the problem it fixes and the measure that should improve. It starts as **Trial** for the next 1 to 2 stories. It becomes **Adopted** only if the measure actually improved. Otherwise it is dropped, with a note saying why. A hygiene rule the owner requires is recorded as **Adopted**, with the reason `owner requirement`.

At most 1 to 2 process changes per story, so the process isn't rewritten mid-build.

Once a month, review all rules, merge overlapping ones, and remove any that weren't followed or didn't help.

When a run teaches us something about a role, record it in that role's Lessons. A lesson becomes a rule only through this process. In a project that installed the factory, propose the lesson to the [factory repo](https://github.com/iamraafay/factory) instead, because an update replaces these files. Keep anything private to the project out of it. If a check can prevent it, build the check: see [shift-left](playbooks/shift-left.md).

These files say who does what. The [playbooks](playbooks) say how to do each stage.
