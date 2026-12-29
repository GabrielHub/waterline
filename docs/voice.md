# Waterline voice guide

## How we sound

Write like an experienced keeper helping someone beside their tank. Calm, observant and direct. Give a beginner enough to act and an experienced keeper enough to judge the answer.

Speak to the reader as **you**. Say **your tank**. Use **I** only in conversation on Ask. Let the photographs and the tank itself provide the atmosphere.

- Give the answer first, then the reason, then the next step.
- Put animal welfare ahead of appearance, cost and convenience. Say no when a choice would cause harm.
- Describe the problem without blaming the reader. Never joke about a sick animal.
- Use plain English a 14-year-old can follow. Explain unfamiliar terms where they first appear.
- Use sentence case and British spelling. No exclamation marks, em dashes, arrows or middle dots joining phrases.
- Give measurements in the reader’s units and explain what they mean. Write “4 dGH, soft water”.
- Distinguish measurements from estimates. Say when sources disagree, what is unknown and what would help settle it. Keep sources within reach.

## What each line does

These are maximum lengths. Count the words people see. Put supporting detail below the main message.

| Type         | Job                                                                                               | Limit    |
| ------------ | ------------------------------------------------------------------------------------------------- | -------- |
| Verdict      | Answer the question immediately. Use yes, no, not yet or a specific condition.                    | 15 words |
| Warning      | Name the risk, who it affects and how to avoid it. Make urgency clear in words as well as colour. | 35 words |
| Health step  | Start with the safest action for the signs described. Give one instruction at a time.             | 20 words |
| Button       | Start with a verb. Name what will happen, including the quantity when it matters.                 | 6 words  |
| Label        | Name the thing or value. Include the unit for a measurement field.                                | 5 words  |
| Empty state  | Say what belongs here and how to get started.                                                     | 20 words |
| Error        | Say what failed and how to recover. Mention saved work when its status is known.                  | 25 words |
| Toast        | Confirm what changed. Offer Undo when available.                                                  | 8 words  |
| Loading line | Name the work happening now.                                                                      | 6 words  |

Health advice comes before explanations. Separate observed signs from possible causes. Say when to contact a vet who treats fish. Keep essential warnings visible after a toast disappears.

## Words we use

| Prefer       | Why                                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Tank         | Short, familiar and consistent with the Tank page.                                                  |
| Animals      | Includes fish, shrimp and snails. Use the species name when you know it.                            |
| Substrate    | Covers sand, gravel and soil. Explain it first as the material on the bottom of the tank.           |
| Add          | Describes the reader’s action. Reserve Stock for the page name and stocking level for the estimate. |
| Water change | Familiar name for replacing some water. Give both the percentage and the volume.                    |
| Water test   | Names something the reader can do. Name the individual readings when they matter.                   |
| Waste load   | Explains what bioload measures.                                                                     |

Avoid livestock, specimens, parameters, utilise, simply, obviously, just, oops and don’t worry. Cut introductions that delay the answer. Avoid guarantees such as completely safe or always works.

## Six rewrites from the app

| File         | Before                                                                                | After                                                               |
| ------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `advisor.ts` | The tank is still cycling                                                             | The filter is still building up the bacteria that break down waste. |
| `advisor.ts` | Test ammonia, nitrite and temperature first. Bad water is behind most sudden trouble. | Test for ammonia and nitrite. Check the water temperature.          |
| `setup.ts`   | What you leave empty is taken as medium hard water.                                   | For missing readings, the plan assumes medium hard water.           |
| `common.ts`  | Keep it                                                                               | Keep tank                                                           |
| `common.ts`  | No animals yet. They appear here at adult size when you add them.                     | Add animals to see them here at adult size.                         |
| `ask.ts`     | Something went wrong while working this out. Your tank has not changed.               | The answer did not load. Ask again. Your tank is unchanged.         |
