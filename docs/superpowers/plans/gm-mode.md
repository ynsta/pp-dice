# Plan: GM Mode & Secret Roll Interception (issue #1)

## Goal

Let the GM optionally enter physical dice for their own rolls and NPC rolls, and optionally for
secret/blind rolls. Both options are off by default, so existing behaviour is unchanged.

## Requirements

1. New client setting `interceptGmRolls` (Boolean, default `false`, `config: true`).
   When on, rolls whose resolved context is not a player actor (NPCs, or rolls with no actor
   such as a GM `/r 1d20`) are intercepted as well.
2. New client setting `interceptSecretRolls` (Boolean, default `false`, `config: true`).
   When on, rolls flagged secret / blind / GM-only / self (`isSecretRoll`) are intercepted as well.
3. Rolls evaluated with `options.allowInteractive === false` are NEVER intercepted, whatever the
   settings (sub-rolls, rolls already fulfilled by pp-dice, Foundry non-interactive evaluation).
   Today this is only enforced through `isSecretRoll`; it must become an explicit, separate
   bypass so that `interceptSecretRolls` cannot re-enable it.
4. Module disabled toggle (`enabled = false`) still bypasses everything.
5. Decision rule in `ContextManager.shouldIntercept`:

   ```
   if (!enabled) -> false
   if (options.allowInteractive === false) -> false
   ownerOk  = context.isPlayer || interceptGmRolls
   secretOk = !context.isSecret || interceptSecretRolls
   intercept = ownerOk && secretOk
   ```

## Files

- `src/constants.ts` — add `SETTINGS.INTERCEPT_GM_ROLLS = 'interceptGmRolls'`,
  `SETTINGS.INTERCEPT_SECRET_ROLLS = 'interceptSecretRolls'`.
- `src/main.ts` — register both settings in `init` (after `ENABLED`).
- `src/core/context-manager.ts` — new decision rule above.
- `lang/en.json`, `lang/fr.json` — names + hints for both settings.
- `tests/context-manager.test.ts` — TDD cases:
  - NPC roll: not intercepted by default; intercepted with `interceptGmRolls`.
  - No-actor roll: intercepted with `interceptGmRolls`.
  - Secret player roll: not intercepted by default; intercepted with `interceptSecretRolls`.
  - Secret NPC roll: needs both settings.
  - `allowInteractive: false`: never intercepted, even with both settings on.
  - Module disabled: never intercepted.
- `docs/spec/physical-dice-interception.md` — update trigger/bypass criteria, add a section.
- `docs/user-guide.md`, `README.md` (if they list settings), `CHANGELOG.md` `[Unreleased]`.

## Verification

`npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build`.

## Part 2: review fixes (same release)

1. **Digital fallback deadlock** (`src/core/interceptor.ts`). In the digital fallback paths
   (resolver error, `resolution.isDigital`), the roll is evaluated with the caller's options while
   the queue slot is still held. A sub-roll evaluated inside it that gets intercepted awaits the
   queue held by its own parent: deadlock. Fix: evaluate digital fallbacks with
   `{ ...options, allowInteractive: false }` (sub-rolls then bypass via `shouldIntercept`).
2. **Shared PF2e check context** (`src/core/interceptor.ts`, `src/providers/pf2e.ts`). One global
   `activeCheckContext` is overwritten by concurrent `Check.roll` calls and cleared by whichever
   finishes first. Fix: keep a list of in-flight contexts; `Check.roll` wrappers push their own
   context and remove exactly that one in `finally`. `getPf2eActiveCheckContext(actor?)` returns
   the only context when one is in flight; when several are in flight it returns the one whose
   `actor` matches the given actor (by `uuid` or `id`), else `null`. Keep
   `setPf2eActiveCheckContext` / `clearPf2eActiveCheckContext` exported (clear with no argument
   empties the list) so existing tests keep working.
3. **Preview rolls** (`src/core/interceptor.ts`): rolls evaluated with `options.minimize` or
   `options.maximize` are never intercepted.

Each fix gets a failing test first. Spec/design docs and CHANGELOG `[Unreleased]` ("### Fixed")
updated.
