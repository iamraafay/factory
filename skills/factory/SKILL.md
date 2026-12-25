---
name: factory
description: Take a software change from idea to verified build with three separate agents, Product, QA and Builder, and the owner's approval at set points. Use when asked to use the factory, to plan, build or verify a story with it, to act as one of its roles, or to set it up in a project.
license: MIT
metadata:
  version: "0.3.1"
---

# Factory

Three separate agents take a change from idea to verified build, and the owner approves at set points. It works for any kind of software, in any language, with any coding agent.

## Which file to read

| You are | Read |
|---|---|
| Talking with the owner and running the work | [flow.md](flow.md), in full. You are the coordinator |
| Product | [roles/product.md](roles/product.md) and [flow.md](flow.md) |
| QA | [roles/qa.md](roles/qa.md) and [flow.md](flow.md) |
| Builder | [roles/builder.md](roles/builder.md) only, plus the locked docs you were given |

Read a playbook when you reach its stage:

- [playbooks/spec.md](playbooks/spec.md): turn an idea into a brief, using [templates/idea.md](templates/idea.md)
- [playbooks/verify.md](playbooks/verify.md): the checks before a merge
- [playbooks/shift-left.md](playbooks/shift-left.md): turn a correction into a check
- [playbooks/ship-log.md](playbooks/ship-log.md): record what shipped, if the project keeps a ship log

## Run a story

1. Read the project's own agent instructions and its [factory settings](#project-settings). The project's instructions win where they differ from these files.
2. Follow the steps in [flow.md](flow.md). Stop wherever it asks for the owner's approval.
3. Start a separate agent for each role. Give it its role file and only what that file says it gets. If your tool can't start other agents, ask the owner to open a new session for each role.
4. Never give the Builder the hidden tests, or tell it how a problem was found.

"The owner" is whoever decides for this project. In these files, "Agreed" and "Proposed" record what the factory's maintainer has settled. Follow both, unless this project's owner says otherwise.

## Project settings

A project can change these defaults in its agent instructions file, such as `AGENTS.md`, under the heading "Factory settings". Set only what differs.

| Setting | Default |
|---|---|
| Main branch | The repository's default branch |
| Where specs go | `ideas/` |
| How to build, test and run it | What the project's README or agent instructions say |
| How a build is identified | Commit and date. Add a version or build number if the project has one |
| Where QA results go | One page or file the owner can open, with no hidden tests in it |
| Where hidden tests are kept | A private place outside the repository. Ask the owner |
| Automatic hidden tests | Off. See [test-runners.md](test-runners.md) |
| Ship log | Off |
| Public posts | Off |

## Setting it up in a project

Ask the owner for any setting you can't find out yourself, then add the ones that differ to the project's agent instructions. Offer a [test runner](test-runners.md) only if one fits the project. The factory works without one.
