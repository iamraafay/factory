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
    L --> Q2["QA: write the full test plan, hidden, and run it on the previous build"]
    Q2 --> G{"Owner says go"}
    G --> B["Builder: build on its own branch"]
    B --> T{"CI: unit and screenshot tests"}
    T -->|"any failure"| B
    T -->|"still failing after three fixes"| O
    T -->|"green"| V["QA: write the run plan for this build, then run it"]
    T -->|"green"| J["Product: is it what was meant?"]
    V --> Y{"Both say yes"}
    J --> Y
    Y -->|"first failing case, rounds 1 and 2: stop the round"| B
    Y -->|"no, round 3"| O{"Owner decides what next"}
    Y -->|"yes"| R["QA: save the results and both plans"]
    R --> S{"Owner approves the result"}
    S -->|"approved"| M["Merge"]
    M --> C{"Core code changed, or QA couldn't tell what's affected?"}
    C -->|"yes"| W["QA: full regression"]
    C -->|"no"| N["Nothing more until a release"]
    W --> E["Before every release: full regression on that exact build"]
    N --> E
```

| Step | Who | Hands over | To |
|---|---|---|---|
| 1 | Product | A prototype | Owner, for approval |
| 2 | Product | Requirements, story, acceptance criteria and the approved prototype | Reviewers, for the debate |
| 3 | Reviewers | Blockers, with suggested wording | Product, until none are open. Then the story locks, and the coordinator commits it to the main branch |
| 4 | QA | Results of its hidden [full plan](roles/qa.md#the-full-plan) on the previous build | Coordinator. They go in the results file later |
| 5 | Owner | The go to build | Builder, with the locked docs only |
| 6 | Builder | A branch. Commits follow [commit attribution](#commit-attribution) | [CI](#third-trial-ci-before-qa), which sends any failure back to the Builder |
| 7 | Builder, once CI is green | A build | QA and Product, each on its own machine |
| 8 | QA and Product | Two separate verdicts. QA runs the cases its [run plan](roles/qa.md#the-run-plan) picked, and lists what it skipped and why. On the first failing test case, QA stops the round and hands the failure back | Owner if both say yes, once QA has [saved the results and both plans](process.md#from-idea-to-verified). Builder if either says no, up to the round limit |
| 9 | Owner | Approval of the result. The coordinator checks the branch against [commit attribution](#commit-attribution) before this handoff | Merge |
| 10 | QA | Results of a [full regression](#full-regressions), before every release and after a merge that touches the core code or whose effect QA couldn't tell | Coordinator, then the owner, who decides what ships |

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
| `building` | The Builder is working on it, including fixes after CI fails or after a failed round |
| `testing` | CI is green, and QA and Product are judging a build, or the owner is deciding on the result |
| `merged` | On the main branch, but users can't get it yet. A [full regression](#full-regressions) comes before the release |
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

## Full regressions

**Agreed:** a pull request doesn't get a full regression. [CI](#third-trial-ci-before-qa) runs the project's own unit and screenshot tests on it, and QA runs only what its [run plan](roles/qa.md#the-run-plan) picks for that build. A full regression runs every case on every supported kind of device, at two moments:

1. **Before every release,** always, on the exact build that will be released.
2. **After a merge that touches the [core code](SKILL.md#project-settings),** or whose effect QA couldn't tell.

The coordinator starts it, and brings what it finds to the owner. [qa.md](roles/qa.md#full-regressions) says what it covers. **Proposed:** nothing is released while a full regression is failing, unless the owner accepts the problem.

The risk is that QA skips something the change did break. That can stay on the main branch until the next full regression, which records it as a wrong skip.

## The nightly full run

**Optional, and off by default.** A project with scripted tests can also run all of them overnight, once enough has changed on the main branch. It finds a wrong skip sooner. It is only the scripted part, so it never replaces a full regression.

1. **A script decides, not an agent,** so a quiet night uses no AI. [full-run-due.sh](scripts/full-run-due.sh) counts the lines added and removed since the last full run that passed. Small changes add up from night to night until they reach the limit. [Setting it up](test-runners.md#every-night) takes one scheduled job.
2. **Agreed:** the limit is 300 lines, not counting Markdown files. A project can [change it](SKILL.md#project-settings).
3. **Agreed:** a change to a shared path makes a full run due whatever its size. Use the project's [core code](SKILL.md#project-settings) as the shared paths.
4. **The full run is scripted too.** Start an agent only if a test fails, and only if that failure hasn't been reported yet.
5. **If it fails,** QA handles it like a [failure in a full regression](roles/qa.md#full-regressions). The changes keep counting until a full run passes, so it normally runs again the next night.
6. **After a full regression passes** on the main branch, the coordinator moves the `last-full-run` tag to that commit, so the same changes aren't tested again that night.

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
7. **Changing a locked test or an approved screenshot.** See [locked tests](#locked-tests-and-approved-screenshots).
8. **What happens after three failed fixes** for [CI](#any-failure-goes-to-the-builder).

## First Trial: faster QA rounds

**Trial.** These three rules are the first process Trial. Follow them for the next 1 to 2 stories. It started with five. [Focused QA runs](#second-trial-focused-qa-runs) replaced the other two, the two QA phases and scoped re-checks.

- **Problem:** one QA pass took about 3 hours. Every device was tested on every round, failures were held until the pass ended, and the Builder waited.
- **Measure:** a QA round goes from about 3 hours to under 1 hour. This judges the Trial. It is never a reason to stop a run or drop a case.
- **Trial:** the next 1 to 2 stories.
- **Adopted** only if a QA round is under 1 hour on those stories. Otherwise drop the rules that didn't help, with a note saying why.

### Separate machines

**Trial:** Builder, QA and Product each run on their own dedicated machine. For an iPhone or iPad app, each gets its own cloud Mac. Roles never share a machine or a simulator. Hidden tests stay on the QA machine until the story passes.

The coordinator starts each role on its machine. It never copies hidden tests onto the Builder's machine or Product's machine.

### Fail fast

**Trial:** on the first failing test case, QA stops the round right away and hands the failure back to the Builder, so the Builder can get back to building. It doesn't keep running the remaining cases. The wording is safe to share, with no hidden test details.

### Parallel runs

**Trial:** on its own machine, QA runs independent test cases on several simulators at once. Start with 2 to 3, and adjust if boots or screenshots hang. The same applies to a full regression. If a case fails in a build round, QA still stops the round on that first failure. A full regression keeps going.

## Second Trial: focused QA runs

**Trial:** QA chooses what to test on each build, instead of testing everything or working to a clock. Follow it for the next 1 to 2 stories.

- **The full plan, one for each story.** QA writes it before the build, with a numbered case for each thing to prove. It [stays intact](roles/qa.md#the-full-plan), and all the full plans together are the full regression.
- **The run plan, one for each build.** QA picks cases from the full plans by number and gives a reason for each skip. It [asks three questions](roles/qa.md#the-run-plan): could this change have broken it, what's the cheapest way to prove it, and where could the answer be different?

How it is judged:

- **Problem:** QA ran far more than a change could affect. Even with the first Trial's rules in place, a story's first round took over 2 hours.
- **Measure:** runs on builds use fewer cases than running everything would, and the next [full regression](#full-regressions) finds no wrong skips.
- **Adopted** only if both are true for those stories. Otherwise change or drop it, with a note saying why.

## Third Trial: CI before QA

**Trial:** CI checks every build before QA or Product sees it. CI is the service that runs a project's tests by itself on each push, such as GitHub Actions. Follow this for the next 1 to 2 stories that start building. A story that is already `building` or `testing` finishes without it.

- **Problem:** a change can break a finished feature without anyone noticing, unless someone remembers to run its tests. And QA spends time on builds that a script could have turned away.
- **Measure:** every build QA starts on has passed CI, and neither QA nor the next [full regression](#full-regressions) finds a break that a locked test or approved screenshot should have caught.
- **Adopted** only if both are true for those stories. Otherwise change or drop it, with a note saying why.

### What CI runs

1. **The project's unit tests, and screenshot tests if it has screens,** on every push to a story's branch. A screenshot test compares a screen with its approved picture. CI uses no AI.
2. **Not QA's test cases, and not a full regression.** Those stay with QA.
3. **The same device and system version every time** for screenshots, because another one can change every picture. For a website, that means the same browser version and size. Changing it means the owner approves new pictures.
4. **If a project has no CI yet,** the Builder runs the same tests with one command and reports the result with the build.

### Any failure goes to the Builder

1. **Every CI failure goes to the Builder,** whether it's a unit test or a screenshot. QA and Product start only when CI is green on that exact commit.
2. **After three failed fixes, the Builder stops,** and the coordinator asks the owner what to do next. A failed fix is a push meant to make CI pass that doesn't.
3. **Proposed:** the count starts again once CI is green. A build that fails CI isn't one of the three [build rounds](#rules), because QA and Product never judged it.

### Locked tests and approved screenshots

The Builder can't change these without the owner's yes. Otherwise it could make CI pass by changing the test instead of fixing the code.

1. **Proposed:** the lock covers the tests and screenshots that are already on the main branch. The ones a story adds are locked when it merges. The owner sees its new screenshots when approving the result.
2. **Changing includes** editing, deleting or skipping one, replacing a picture, allowing a bigger difference, or leaving one out of CI.
3. **If the story asks for the change,** the Builder says why and names the criterion. The coordinator shows the owner before and after. Only then does the Builder update the test or picture.
4. **Adding a test is always fine.**

This is an instruction, not a lock. QA [checks the diff](roles/qa.md#when-there-is-a-build) for it.

### Where CI runs

| Project | CI runs on |
|---|---|
| A private Apple app | The owner's Mac, as a [self-hosted runner](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners) |
| Everything else, including a public Apple app | GitHub's own machines, or those of the service that hosts the project |

- **Never use the owner's Mac for a public project.** A stranger's pull request could run code on it. Move CI to GitHub before making a private project public.
- **The Mac has to be awake.** If it isn't, CI waits.
- **CI isn't a role.** Each role still has [its own machine](#separate-machines), and no role moves to the Mac that runs CI.

### Simulators in this Trial

Rules 4 to 6 under [Simulators](#simulators) are part of this Trial.

## Simulators

These rules cover emulators too. Rules 1 to 3 are **Adopted**, with the reason `owner requirement`. Rules 4 to 6 are on **Trial** with [CI before QA](#third-trial-ci-before-qa).

1. **Agents never create a simulator,** in any project, and never delete one. Only the owner does. Erasing the data on one isn't deleting it. Copies count as creating: Xcode makes them when it runs tests in parallel, so turn that off with `-parallel-testing-enabled NO`.
2. **Ask [Hallkeeper](https://github.com/iamraafay/hallkeeper) for a turn before you use a simulator or build with Xcode,** and use exactly the simulator it gives you. Hallkeeper is a Mac app that makes agents take turns. [Its README](https://github.com/iamraafay/hallkeeper#for-agents) has the command, which is inside the app. This goes for every project and every role, and for CI on the owner's Mac. If there's a wait, wait. If Hallkeeper is closed, ask the owner to open it. If its list is empty or has nothing that fits, ask the owner to add a simulator. Don't go around it.
3. **Without Hallkeeper,** which means a machine that doesn't have version 0.2.0 or later, and always for emulators, use only the existing simulators the owner has allowed for the project, listed in its [settings](SKILL.md#project-settings). If none is listed, none fits, or the one you need is in use, ask the owner through the coordinator. Never pick another one yourself.
4. **CI has its own simulator,** one for each project, and no agent uses it. The owner chooses it. On GitHub's machines, CI uses one that comes with the machine, so rules 2 and 3 don't apply there.
5. **Every agent gives its simulators back when it's done.** With Hallkeeper, end your turn. Without it, shut them down. The Builder does it before it commits. **Proposed:** an agent also does it before it stops to wait for an answer.
6. **QA decides how to use the simulators it was given,** including when to erase their data.

Hallkeeper can also block commands that skip the line. That is off until the owner agrees to it for that project, because it goes in the project's Claude Code settings.

Hallkeeper doesn't change who works where: each role still has [its own machine](#separate-machines).

## Rules

1. **Criteria lock before the build,** and the locked story is committed before it starts. Otherwise they could be adjusted to fit what got built.
2. **Both have to say yes.** QA and Product judge separately, and neither can overrule the other.
3. **The Builder hears what is wrong, not how it was tested.** "The 1 is hard to see on dark tiles" is fine. The check that found it is not.
4. **Three build rounds per story.** A round is one build judged by QA and Product. If the third is still a no, the story goes back to the owner, who decides whether to change it, allow more rounds or stop. Every "what is wrong" message tells the Builder a little more about the hidden tests, so with enough rounds it could build to pass them.
5. **The owner decides what ships.** A bug that a full regression finds goes to the owner. It doesn't reopen a merged story unless the owner says so.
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
| Saved results and test plans, in `process/qa-results/` | Yes | Yes | Not until its story is merged |
| QA results, by criterion | Yes | Yes | Yes |

Until the story passes, hidden tests stay on the QA machine. They don't go in the product repo, shared project files or a published page. After it passes, QA saves the full plan and run plans with the results: see [the process folder](process.md). They never go in the factory repo.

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
