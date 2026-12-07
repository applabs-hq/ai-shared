# Scenarios: decide or defer

Status: CANDIDATES, not yet confirmed by the user. Written from general
point-of-sale knowledge and what was said in conversation, not from a read of the
POS code. The "Suggested" column is a proposal; the user's verdict replaces it.

Outcomes:

1. **Decide** and log it.
2. **Decide, isolate, flag** for review.
3. **Park** the question and work elsewhere.
4. **Never** without the user.

Read each scenario for its reason. The reason is what carries over to cases not
listed here.

## Confirmed by the user

These are settled, not candidates.

| # | Situation | Outcome | Why |
|---|---|---|---|
| U1 | A screen, panel, dialog or menu has no design at all. (Robbie, 2026-11-26) | 2: have a design agent design it first, build from that design, and flag it | The user does not want UI created blind, and does not want to be asked for the design either. Write a brief, give it to a design agent separate from the builder, have it produce a rendered design in the existing visual language, then build from it. Start design agents early so no builder waits. List every agent-made design in the report so the user can review them. |
| U2 | A screen has a design, but a state of it is not pictured (empty, loading, error, a toast). | 2 | It is not a new screen. Build it from the design system and flag it with a screenshot. |

Scenario 1 and 2 in the candidates below cover the same ground as U2 and are
superseded by it where they differ.

## Gaps in spec and designs

| # | Situation | Suggested | Why |
|---|---|---|---|
| 1 | The designs have no empty state for a list (no open orders, no search results). | 1 | Cheap, local, and easy to restyle. Follow the look of nearby screens. |
| 2 | The designs have no error state for a failure on the payment screen. | 2 | Staff see this under pressure with a customer waiting, so the user will have opinions. Build a clear, safe default and flag it. |
| 3 | Spec and design disagree on wording of a label or message. | 1 | Copy is trivial to change. Use the design for wording, the spec for behaviour. |
| 4 | Spec and design disagree on a flow: one has a confirmation step before voiding an order, the other doesn't. | 2 | Pick the safer option (confirm), since removing a step later is easier than recovering from accidental voids. |
| 5 | A design exists only at tablet size but the spec says smaller screens are supported. | 2 | A reasonable responsive layout is a guess at design intent. Build it, flag it. |
| 6 | The old POS does something useful that neither spec nor designs mention (for example, it prints a docket automatically at a certain step). | 2 | Staff rely on behaviour nobody wrote down. Match the old app and flag it, so the user can confirm or drop it. |
| 7 | The old POS does something that looks like a bug, and it does not involve money. | 2 | Don't copy an apparent bug. Do the sensible thing and flag the difference. |
| 8 | The old POS does something that looks like a bug, and it affects a price, tax, or total. | 3 | It may be a deliberate rule or something reports depend on. A wrong guess changes what customers are charged. |
| 9 | An acceptance item can be met to the letter in a way that clearly misses its intent. | 2 | Build to the intent, and say that you read it that way. |
| 10 | Two acceptance items contradict each other. | 3 | Park the pair, build everything that doesn't depend on them. |

## Architecture and dependencies

| # | Situation | Suggested | Why |
|---|---|---|---|
| 11 | The spec gives architectural principles but not folder layout, naming, or internal patterns. | 1 | This is exactly the "how" that was handed over. Choose, record it once, stay consistent. |
| 12 | A well-maintained open-source package with a permissive licence would save real work. | 1 | Normal engineering. Log the package and why. |
| 13 | The best package for the job is unmaintained or has a copyleft licence. | 1 | Choose an alternative or write it. Only park if there is truly no other route. |
| 14 | A paid service or commercial SDK would solve the problem. | 4 | Spending money and signing up to terms are not the agent's calls. |
| 15 | The specified architecture is awkward for one feature, and a local exception would be simpler. | 2 | Make the exception small and contained, and flag it so the user can judge whether the architecture needs adjusting. |
| 16 | The specified architecture looks unworkable for a core requirement (for example, working offline). | 3 | This is the user's design. Park with a clear explanation and a proposed fix, and keep building the parts it doesn't affect. |
| 17 | Code from the old POS could be copied across and adapted. | 1 | Fine where it fits the new architecture. Don't carry over structure the rebuild is meant to replace. |

## Shared code and the API

| # | Situation | Suggested | Why |
|---|---|---|---|
| 18 | The API is missing an endpoint or field the new POS needs. | 3 | Other apps use the same API. Build the client against the shape you need behind an interface, stub it, and park the API change as a question. |
| 19 | The API returns something that looks wrong. | 3 | Don't fix the API. Work around it in the client if that is clean, and report it either way. |
| 20 | A change to the shared library would make the new POS cleaner. | 3 | It reaches into every app that uses it. Wrap or extend locally and park the suggestion. |
| 21 | An unrelated bug or piece of tech debt turns up in another repo or in the old POS. | 1 | Note it in the report and leave it alone. Out of scope work is not a favour on an unattended run. |

## Money and payments

| # | Situation | Suggested | Why |
|---|---|---|---|
| 22 | The spec is silent on a rounding or split-bill detail, and the old POS has a clear behaviour. | 2 | Match the old app exactly and flag it. Existing behaviour is the safest default for money. |
| 23 | Same as above, but the old POS is inconsistent or unclear. | 3 | No safe default exists. |
| 24 | A total computed in the app differs from the server's by a cent. | 3 | Someone has to decide which side is the source of truth. Don't paper over it with a fudge. |
| 25 | The payment terminal can't be reached or isn't available in the test setup. | 1 | Build against the simulator or a mock and mark the item `passed-mock`. Not a reason to stop. |
| 26 | A refund or void case isn't covered (for example, partial refund of a split payment). | 3 | Hard to undo once shipped and easy to get wrong. Build the covered cases, park the rest. |
| 27 | A real card or a real transaction would prove the payment flow works. | 4 | Real money, no exceptions. |

## Test environment and data

| # | Situation | Suggested | Why |
|---|---|---|---|
| 28 | Testing needs new data in the shared test environment (a venue, products, staff). | 1 | Create it with a clear prefix, log what was created, and clean up only what you created. |
| 29 | Testing would be easier after changing or deleting test data that already exists. | 4 | Other people and other apps may depend on it. |
| 30 | The test environment goes down in the middle of the run. | 1 | Carry on with work that doesn't need it, retry now and then, and say in the report what couldn't be verified. |
| 31 | Credentials for production, or anything that looks like them, turn up in a config file. | 4 | Don't use them, don't copy them. Mention in the report that they are reachable. |
| 32 | Saving work by pushing the job branch to the remote. | 1 | Allowed for the job branch only. No pull requests, no merges, no other branches. |

## Running the job

| # | Situation | Suggested | Why |
|---|---|---|---|
| 33 | A reviewer reports small visual differences from the designs (a few pixels of spacing, a slightly different shade). | 1 | Fix what is cheap. List the rest in the report. Don't spend hours of the run on polish. |
| 34 | A test fails, then passes when run again. | 1 | Look into it once. If the app is at fault, fix it. If the test setup is flaky, log it. Never delete or loosen the test. |
| 35 | Accessibility or performance isn't mentioned in the spec. | 1 | Meet a sensible baseline as you go. Don't turn it into a project. |
| 36 | The time or spend limit is close and a good share of the acceptance list is still open. | 1 | Stop adding breadth. Make sure the core flows run end to end, leave the build working, and write the report. |
