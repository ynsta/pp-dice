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
