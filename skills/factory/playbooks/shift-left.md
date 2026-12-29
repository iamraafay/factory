# Playbook: shift-left

**The rule:** every time you correct an agent, encode the correction so the mistake cannot happen again. A correction that lives only in chat will be repeated.

## Order of preference

Pick the earliest, most automatic option that works.

1. **Types / architecture** — make the wrong thing impossible to express.
2. **Lint rule** — the error message names the fix, so the agent can self-correct.
3. **Test or CI check** — a failing case that reproduces the mistake.
4. **Verification skill / script** — a reusable check the verifier runs.
5. **Instruction in a skill or brief** — last resort. Prose is the weakest guard. A new factory rule still goes through [changing the factory](spec.md#changing-the-factory): problem, measure, and a Trial.

## Steps

1. **Notice.** You (or a reviewer) fix something an agent got wrong.
2. **Name the class.** Not "this function was wrong", but "agents forget X when doing Y".
3. **Reproduce.** Write the smallest failing check that catches it.
4. **Encode.** Land the check in the earliest layer from the list above.
5. **Prove.** Revert the fix locally and confirm the new check fails. Then restore.
6. **Record.** One line in the ship log, or the PR if there isn't one: what slipped, what now blocks it.

## Example

- Mistake: workers keep hard-coding a base URL.
- Weak fix: add "don't hard-code URLs" to the brief.
- Shift-left fix: lint rule banning string literals matching `https?://` outside `config/`, with an error pointing at the config helper.

## Rules

- Same correction twice means you skipped this playbook.
- Prefer deleting a bad pattern's ability to exist over documenting it.
- Keep checks fast. A slow guard gets skipped.
- Don't add a rule you haven't seen fail.
- Review the guards monthly. Remove ones that no longer catch anything.

## Where it feeds

Shift-left output goes back into the [Verification Gate](verify.md) and into future [specs](spec.md). That is the loop closing: each project makes the next one safer.
