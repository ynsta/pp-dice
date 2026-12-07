# Plan: Intercept non-interactive (blind) rolls when secret interception is on

## Bug

With `interceptSecretRolls` on, the Recall Knowledge action from the pf2e-hud module never prompts,
while Recall Knowledge from the PF2e sheet does.

## Root cause (evidence)

- `ContextManager.shouldIntercept` (1.0.14) returns `intercept: false` for every roll evaluated with
  `options.allowInteractive === false`, before the secret setting is consulted.
- PF2e evaluates every blind roll that way: `check.ts:178`
  `const allowInteractive = context.messageMode !== "blind"`, same in `damage.ts:161` and
  `chat-log.ts:81`. So blind PF2e checks can never be intercepted.
- pf2e-hud `src/actions/recall-knowledge.ts`: rolls `new Roll("1d20").evaluate({ allowInteractive: false })`
  (the die shown to the GM), then calls `statistic.roll({ createMessage: false, messageMode: "blind",
  skipDialog: true })` once per skill/lore only to read each total modifier; the die results of
  those checks are discarded.
- The `allowInteractive === false` bypass was added only to protect sub-rolls evaluated inside a
  roll pp-dice is already resolving (they inherit the parent's options and would deadlock on the
  prompt queue).

## Fix

1. `src/core/interceptor.ts`: module-level counter `resolvingDepth`. Increment before each
   `wrapped(...)` call made after a prompt (physical path, digital fallback, resolver error), and
   decrement in `finally`. At the top of `interceptRollEvaluation`, when `resolvingDepth > 0`,
   return `wrapped(options)` without interception (sub-roll of a roll being resolved).
2. `src/core/context-manager.ts`: remove the absolute `allowInteractive === false` bypass.
   `isSecretRoll` already returns true for it, so those rolls are intercepted only when
   `interceptSecretRolls` is on (and the owner rule allows it). Default behaviour (setting off) is
   unchanged.
3. Silent checks: add `isSilent?: boolean` to `RollEvaluationContext`. `PF2eContextProvider` sets
   it when the matched check context has `createMessage === false`. `shouldIntercept` never
   intercepts a silent roll (its die is not shown; e.g. pf2e-hud's per-skill modifier rolls,
   which would otherwise open ~10 prompts).

## Tests (write first)

- allowInteractive:false + interceptSecretRolls off: not intercepted.
- allowInteractive:false + interceptSecretRolls on, player actor: intercepted.
- PF2e check context with createMessage:false: not intercepted even with both settings on.
- Sub-roll evaluated while a parent roll is being resolved (wrapped calls interceptRollEvaluation
  re-entrantly): bypassed, no deadlock, parent resolves.

## Docs

Spec bypass criteria, design doc, CHANGELOG `[Unreleased]` "### Fixed".
