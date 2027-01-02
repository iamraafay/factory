---
name: factory
description: Take a software change from idea to verified build with three separate agents, Product, QA and Builder, and the owner's approval at set points. Use when asked to use the factory, to plan, build or verify a story with it, to act as one of its roles, or to set it up in a project.
license: MIT
metadata:
  version: "0.7.2"
---

# Factory

Three separate agents take a change from idea to verified build, and the owner approves at set points. Each role runs on its own dedicated machine. For an iPhone or iPad app, that is its own cloud Mac. It works for any kind of software, in any language, with any coding agent.

## Which file to read

| You are | Read |
|---|---|
| Talking with the owner and running the work | [flow.md](flow.md), in full. You are the coordinator |
| Product | [roles/product.md](roles/product.md) and [flow.md](flow.md) |
| QA | [roles/qa.md](roles/qa.md) and [flow.md](flow.md) |
| Builder | [roles/builder.md](roles/builder.md) only, plus the locked docs you were given |

[process.md](process.md) describes the `process/` folder: where ideas, stories and QA results are kept, and what is saved when. Everyone except the Builder reads it.

Read a playbook when you reach its stage:

- [playbooks/spec.md](playbooks/spec.md): turn an idea into a brief, using [templates/story.md](templates/story.md). A factory rule or process change uses the same playbook: see [changing the factory](playbooks/spec.md#changing-the-factory)
- [playbooks/verify.md](playbooks/verify.md): the checks before a merge
- [playbooks/shift-left.md](playbooks/shift-left.md): turn a correction into a check
- [playbooks/ship-log.md](playbooks/ship-log.md): record what shipped, if the project keeps a ship log

## Run a story

1. Read the project's own agent instructions, its [factory settings](#project-settings) and its [tracker](flow.md#the-tracker). The project's instructions win where they differ from these files.
2. Follow the steps in [flow.md](flow.md). Stop wherever it asks for the owner's approval.
3. Start a separate agent for each role, each on its own dedicated machine. For an iPhone or iPad app, each gets its own cloud Mac. Roles never share a machine or a simulator. Give it its role file and only what that file says it gets. If your tool can't start other agents, ask the owner to open a new session for each role, on that role's machine.
4. Never give the Builder the hidden tests, or tell it how a problem was found. Hidden tests stay on the QA machine until the story passes.

"The owner" is whoever decides for this project. In these files, "Agreed" and "Proposed" record what the factory's maintainer has settled. Follow both, unless this project's owner says otherwise. A new rule starts as **Trial**. A hygiene rule the owner requires is recorded as **Adopted**, with the reason `owner requirement`. See [changing the factory](playbooks/spec.md#changing-the-factory). Every commit, merge, tag, and pull request follows [commit attribution](flow.md#commit-attribution).

## Project settings

A project can change these defaults in its agent instructions file, such as `AGENTS.md`, under the heading "Factory settings". Set only what differs.

| Setting | Default |
|---|---|
| Main branch | The repository's default branch |
| Commit identity | The project owner's name and email. Every commit, merge commit, and tag uses them. Ask the owner if nothing says. See [commit attribution](flow.md#commit-attribution) |
| Where stories go | `process/stories/`, one file for each story. See [the process folder](process.md) |
| Tracker | `process/IDEAS.md`. See [the tracker](flow.md#the-tracker) |
| Supported devices | Universal: every kind of device the build can run on. QA asks if nothing says. See [supported devices](roles/qa.md#supported-devices) |
| Primary device | One typical device or simulator. QA tests each build on this one, and adds another only where the change could behave differently. See [the run plan](roles/qa.md#the-run-plan) |
| Core code | The code nearly everything depends on, such as the main logic and how data is saved. QA suggests the list of files. A merge that touches them needs a [full regression](flow.md#full-regressions) |
| CI | On every push to a story's branch: unit tests, and screenshot tests if the project has screens. A private Apple app uses the owner's Mac. Everything else uses GitHub. See [CI before QA](flow.md#third-trial-ci-before-qa) |
| Simulators | None until the owner allows some. List them by name. Agents use only these where [Hallkeeper](flow.md#simulators) can't hand them out, and never create one |
| CI simulator | One for each project, such as an iPhone with a fixed iOS version. The owner chooses it from the ones that exist, and only CI uses it. List it here so agents know to leave it alone |
| Role machines | Builder, QA and Product each have their own. For iOS, each has its own cloud Mac. Roles never share a machine or a simulator |
| How to build, test and run it | What the project's README or agent instructions say |
| How a build is identified | Commit and date. Add a version or build number if the project has one |
| Where QA results go | `process/qa-results/`, one file for each story, with the same name as the story. Saved once the story passes. Each full regression gets its own file there |
| Where hidden tests are kept | On the QA machine, outside the repository, until the story passes. Then the full plan and the run plans are saved with its results |
| Nightly full run | Off. If the project [schedules it](test-runners.md#every-night), it runs once 300 lines have changed since the last one that passed. See [the nightly full run](flow.md#the-nightly-full-run) |
| Automatic hidden tests | Off. See [test-runners.md](test-runners.md) |
| Ship log | Off |
| Public posts | Off |

## Setting it up in a project

1. Ask the owner for any setting you can't find out yourself, including which devices the product supports, which primary device QA should use, which files are its core code, which existing simulators agents may use, which machine each role runs on, and the name and email to use on every commit, merge commit, and tag. Add the ones that differ to the project's agent instructions.
2. Create the [`process/` folder](process.md), with `IDEAS.md` from [templates/tracker.md](templates/tracker.md). If the project already has specs or a list of ideas, [bring them in](#adding-a-tracker-to-a-project-that-already-has-specs).
3. Check whether the project has [CI](flow.md#third-trial-ci-before-qa). If not, set it up before the next story starts building: one command that runs the unit and screenshot tests, where it runs, and which existing simulator the owner keeps for it, if it needs one. Ask the owner before installing anything on their Mac.
4. Offer a [test runner](test-runners.md) only if one fits the project. The factory works without one.
5. Tell the owner that the [full regression](flow.md#full-regressions) is what catches anything QA wrongly skipped, and when it runs. If the project has many scripted tests and long gaps between releases, offer the optional [nightly full run](test-runners.md#every-night) too.

### Moving to the process folder from an earlier version

Before v0.7.0, specs went in `ideas/`, the tracker was `ideas/TRACKER.md`, and all QA results shared one page. Ask the owner which they prefer:

- **Move them.** Move the specs to `process/stories/` and the tracker to `process/IDEAS.md` with `git mv`, then fix the links. Wait until no story is `building` or `testing`.
- **Keep them where they are.** Name the current places in the project settings. New stories then go there too.

Either way, keep the old results page as it is, and give each new story its own results file. Don't add old test cases to the repository unless the owner asks.

### Adding CI to a project from an earlier version

Before v0.7.2, the factory didn't say when CI runs. Let a story that is `building` or `testing` finish first. Then set CI up as in step 3 above. The tests already on the main branch are locked from then on. If there are screens but no approved screenshots, take the first set from the main branch and ask the owner to approve it.

### Moving to full plans from an earlier version

Stories tested before v0.7.1 have no full plan, so a full regression would miss them. Before the first one, QA writes a full plan for each of those stories whose features still exist, from the story and its old results. Keep those plans on the QA machine, and ask the owner before adding them to the repository. Stories still in progress get their full plan before their next build.

### Adding a tracker to a project that already has specs

1. If the project already has one file that lists its ideas and stories, keep it. Name it in the project settings, and add any section from the template that it lacks. Otherwise create one from the template.
2. Add a line for every spec, with links to the spec and its pull request. Check the real state of each one, because the status in an old spec may be out of date.
3. Change old statuses to the [shared ones](flow.md#statuses), in the tracker and in the specs. From earlier versions of the factory: `draft` becomes `drafting`, `verifying` becomes `testing`, and `building` and `parked` stay the same. `specced` becomes `needs approval`, or `locked` if the story has locked. `shipped` becomes `released`, or `merged` if users can't get it yet.
4. Add requests and decisions from chats, issues and launch lists you can read. Ask the owner about anything unclear instead of guessing.
