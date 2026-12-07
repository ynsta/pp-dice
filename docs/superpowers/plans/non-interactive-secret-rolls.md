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

## Revision after independent review (supersedes parts of "Fix" above)

Review findings verified against PF2e source: `check.ts:179` builds `CheckRoll` with empty roll
data; `check.ts:150-176` copies `context.identifier` / `context.type` into the roll options;
`crafting/craft.ts:57` uses `createMessage: false` and still uses the die; `check.ts:89` sets
`messageMode = "gm"` (not `"blind"`) for GM secret checks.

R1. **Context matching by roll** (`src/core/interceptor.ts`, `src/providers/pf2e.ts`):
`getPf2eActiveCheckContext(actor?, roll?)`. Empty: null. One context: that one. Several:
first context whose `identifier` equals `roll.options.identifier` (and, when both are
defined, `type` equals `roll.options.type`); else match by actor uuid/id; else null.
`PF2eContextProvider.resolveContext` passes the roll, and re-queries after all actor
fallbacks when no context was matched before.
R2. **Narrow silent rule**: `isSilent` only when the matched context has
`createMessage === false` AND `messageMode === "blind"` AND its `options` (Set or array)
contains `"action:recall-knowledge"` (pf2e-hud Recall Knowledge modifier-only checks).
Craft / Repair / other `createMessage: false` checks keep being intercepted.
R3. **No-prompt zones**: counter `noPromptDepth`. Wrap (libWrapper `WRAPPER` when available,
else monkey-patch guarded by `_ppDiceWrapped`) `foundry.applications.ux.TextEditor.enrichHTML`
(static, async) and `Roll.simulate` (static, async) to increment/decrement it in `finally`.
In `interceptRollEvaluation`, bypass when `noPromptDepth > 0 && options.allowInteractive === false`.
Register alongside the existing interception; skip silently when a target does not exist.
R4. **Narrow re-entrancy guard**: bypass only when `resolvingDepth > 0 && options.allowInteractive === false`.
R5. **GM secret checks**: in `PF2eContextProvider`, the roll is secret when `isSecretRoll(...)`
OR the matched check context has a `messageMode` other than `"public"`.

Tests: N (>= 3) concurrent contexts for the same actor with identical identifier resolve to a
silent context for every roll; Craft-like `createMessage: false` non-blind check is intercepted;
blind `createMessage: false` without the recall-knowledge option is intercepted (with secret
setting on); allowInteractive:false roll inside an enrichHTML / simulate zone is not intercepted
while an interactive roll inside the zone still is; re-entrancy test updated to pass
`allowInteractive: false` to the sub-roll, plus an unrelated interactive roll during
`resolvingDepth > 0` still prompts; GM secret check (`messageMode: "gm"`) is not intercepted
with `interceptSecretRolls` off and is with it on.

Manual Foundry check before release: pf2e-hud Recall Knowledge with >= 3 skills gives exactly
one prompt (d20) with `interceptSecretRolls` on and the PC token selected; journal with
`[[1d20]]` opens without a prompt.
