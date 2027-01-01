# NNN — Title

- **Status:** idea | drafting | needs approval | locked | building | testing | merged | released | parked | dropped | Trial | Adopted
- **Platform / Stack:** (web, backend, mobile, CLI, AI-native, ...)
- **Supported devices:** (list them, or "universal, not confirmed by the owner")
- **Owner:** 
- **Created:** YYYY-MM-DD
- **Approved prototype:** (link)
- **QA results:** (link, once the story passes)

## Problem

One paragraph. Who hurts, how often, and what they do today. For a process change, name the problem the new rule fixes.

## Target User

Who uses this first? Be specific.

## Non-goals

What this deliberately does not do. At least three.

- 
- 
- 

## Demoable Output

What makes a compelling 15–30 second demo? Describe the exact shot: start state, one action, visible result.

## What changes

In plain words, what a user will notice.

## What stays the same

What must still work exactly as it does today.

## Acceptance criteria

Numbered, so results and fixes can point to them. Each one is something a user can observe. The wording is final once the story locks.

1. 
2. 
3. 

## Verification gate

Exact checks that must pass before merge. The Builder reads this file, so leave out QA's test cases and anything about how a criterion will be tested.

- [ ] Unit tests, and screenshot tests if there are screens, pass in CI
- [ ] QA: every acceptance criterion works
- [ ] Product: the build is what the owner meant
- [ ] Live check: (run the product on the primary device or simulator, and on any other device where this change could behave differently, and capture proof. Other devices are covered by the full regression before a release)

## Process trial

For a factory rule or process change only. Otherwise delete this section. See [changing the factory](../playbooks/spec.md#changing-the-factory). A hygiene rule the owner requires is Adopted with the reason `owner requirement`, and skips Trial.

- Process change: Trial | Adopted | dropped
- Problem the rule fixes:
- Measure that should improve, with a before and after (example: a QA round goes from about 3 hours to under 1 hour):
- Trial stories (the next 1 to 2 stories):
- Result after 1 to 2 stories:
- Adopted, or dropped and why:

## Ship Log Links

- 
