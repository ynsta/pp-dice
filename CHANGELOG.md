# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.15] - 2026-12-07

### Fixed

- **Blind Rolls with Secret Interception:** Rolls evaluated non-interactively (`allowInteractive: false`, how PF2e evaluates every blind roll, e.g. Recall Knowledge from pf2e-hud) are now treated as secret and prompted when `interceptSecretRolls` is on, instead of always rolling digitally.
- **GM Secret Checks:** PF2e/SF2e checks whose check context has a non-public `messageMode` (e.g. `"gm"` for GM secret checks) are now treated as secret, so they are prompted only when `interceptSecretRolls` is on.
- **pf2e-hud Recall Knowledge:** Its per-skill modifier-only checks (no chat message, blind, `action:recall-knowledge`) are never intercepted, so only the shown d20 prompts. Other checks without a chat message (Craft, Repair, ...) are still intercepted.
- **Parallel PF2e/SF2e Checks:** With several checks in flight, a roll is matched to its check context by roll identifier (and type), then by actor, instead of losing its context.
- **Inline and Simulated Rolls:** Non-interactive rolls evaluated while enriching HTML (inline `[[1d20]]` rolls in journals and descriptions) or by `Roll.simulate` never prompt.
- **Sub-Roll Re-entrancy:** Non-interactive sub-rolls evaluated while a roll is being resolved bypass interception through an explicit resolving counter; unrelated interactive rolls in the meantime are still prompted.

## [1.0.14] - 2026-12-07

### Added

- **GM / NPC Roll Interception (optional):** New client setting `interceptGmRolls` (default off) prompts for physical dice on NPC and actor-less GM rolls too.
- **Secret Roll Interception (optional):** New client setting `interceptSecretRolls` (default off) prompts for physical dice on secret, blind, GM-only and self rolls too.

### Fixed

- **Digital Fallback Deadlock:** Digital fallbacks (resolver error or digital choice) now evaluate non-interactively so sub-rolls no longer wait on the prompt queue held by their parent roll.
- **Overlapping PF2e/SF2e Checks:** Concurrent `Check.roll` calls now track their own context and are matched by actor, instead of overwriting or clearing each other's context.
- **Preview Rolls:** Rolls evaluated with `minimize` or `maximize` are never intercepted.

## [1.0.13] - 2026-09-24

### Added

- **Player Initiative Interception:** Intercept initiative rolls for player characters (`actor.type === 'character'` or player-owned) triggered from the Combat Tracker or character sheets.
- **System Support (PF2e, SF2e & Generic):** Context-aware initiative handling for Pathfinder 2e and Starfinder 2e via `Check.roll` (with contextual `"<Actor> — Initiative"` prompt title), and generic Foundry core support via `Combatant#getInitiativeRoll`.
- **Sequential Prompt Queue:** Multiple player initiatives rolled together (e.g. "Roll All PCs" or "Roll All") queue prompts sequentially without dialog collisions or lost focus.
- **Automatic NPC Initiative Bypass:** NPC combatants automatically bypass manual entry prompts and roll digitally via native RNG without GM intervention.

## [1.0.12] - 2026-09-24

### Fixed

- **Character Sheet & Item Strike Interception:** Added item identifier lookup (`roll.options.identifier`) and active sheet lookup (`ui.windows`) so rolls from character sheets are intercepted even when the token is not currently selected on the canvas.

- **Roll Interception Restoration:** Restored controlled token fallback without requiring explicit target flags, supporting PF2e `CheckRoll` and generic canvas token rolls.
- **In-person Player Character Support:** Restored `actor.type === 'character'` recognition in PF2e and generic providers, allowing character roll interception in in-person GM-operated games where `hasPlayerOwner` is false.
- **Defensive Sub-roll Check:** Guarded `roll._root` bypass against self-referential references.

- **Foundry v14 Scene Controls:** Adapted `getSceneControlButtons` hook to support Foundry v14 `Record<string, SceneControl>` structure and `onChange` callback on `tokens` layer, with defensive fallback for legacy arrays.
- **Resolver Queue Deadlock Protection:** Caught asynchronous and synchronous `ApplicationV2.render()` rejections to guarantee the sequential roll queue promise always settles via digital fallback.
- **Resolver Keydown Scoping:** Restricted window-level capture listeners to the resolver modal element or document body, preventing key hijacking in chat, journals, or external inputs.
- **Roll Secrecy & v14 `messageMode`:** Unified secret roll detection in `roll-helpers.ts` across `messageMode`, `rollMode`, and core settings; prevented prompts on secret/blind/gm/self rolls.
- **Input Validation & Sanitization:** Enforced strict integer validation within `1..faces` on physical dice submit; clamped injected term values in `applyPhysicalResults`.
- **Dice So Nice 3D Dice Skip:** Migrated 3D animation suppression to official DSN hooks (`diceSoNiceMessagePreProcess` and `flags.dice-so-nice.skip`), eliminating roll option mutations.
- **Modern Chat Hook:** Upgraded chat badge injection to modern Foundry `renderChatMessageHTML` hook and safe DOM element creation.
- **Sub-roll Bypass:** Bypassed interception when `roll._root` is present to avoid intercepting inner terms of parenthetical or pool expressions.
- **Fortune / Misfortune Accuracy:** Switched fortune and misfortune detection to term modifier inspection (`2d20kh`/`2d20kl`) instead of formula substring matching.
- **Privacy & Hygiene:** Scrubbed personal machine paths from example configs and documentation; secured CI workflows with explicit read permissions and version consistency checks.

### Changed

- Polished English and French tabletop RPG terminology across all localization keys.

### Added

- Support for empty `Enter` in dice resolver: pressing `Enter` with empty input fields triggers an immediate digital roll.
- Direct input and frame keydown listener for `Escape` and `R` (`KeyR`), ensuring instant digital roll even when input fields are focused.
- Canvas pause suppression: `Space` key events inside the resolver dialog are suppressed to avoid pausing Foundry during input.

### Changed

- Repositioned the chat card physical roll badge to stack neatly under the timestamp and trash icon, avoiding horizontal crowding with the character name.
- Shortened badge copy to compact "Physical" (EN) / "Physique" (FR) alongside the d20 die icon.
- Modularized chat badge rendering logic into dedicated `chat-badge.ts` with comprehensive unit tests.

### Fixed

- Forced vertical column layout for chat card metadata so the physical roll badge always stacks cleanly under the timestamp and delete icon across all systems (including PF2e grid headers).
- Wrapped existing metadata elements inside a dedicated row container (`.pp-dice-meta-row`) and applied `flex-direction: column !important` with high specificity.
- Fixed dice modifier evaluation bypass: physical dice terms no longer set `_evaluated = true` prematurely, allowing Foundry's native `_evaluateModifiers()` to process keep/drop (`kh`/`kl`) modifiers correctly.
- Isolated roll interceptor error boundary: input prompt failures safely fall back to digital rolls, while AST evaluation errors avoid redundant re-execution on mutated term state.
- Standardized `Alt+P` keybinding registration in `init` hook with core modifier formatting so it is reliably listed and customizable in Foundry's **Configure Controls** menu.
- Updated documentation screenshot in `docs/images/screenshot00.webp`.

## [1.0.4] - 2026-09-23

### Changed

- Added `Escape` (alongside `R`) as an immediate digital roll trigger inside the resolver modal.
- Updated digital button label to `Roll Digital (Esc)` (`Lancer virtuel (Échap)`).

## [1.0.3] - 2026-09-23

### Changed

- Replaced `Space` digital roll shortcut with `R` in resolver modal to avoid conflict with Foundry's default game pause keybinding.
- Blocked `Space` from bubbling to prevent accidental game pauses while entering dice.
- Registered toggle keybinding in `init` hook so `Alt+P` is fully configurable in Foundry's **Configure Controls** menu.
- Added live visual re-rendering of the token control tool button on keypress toggle.

## [1.0.2] - 2026-09-23

### Changed

- Declared module system-agnostic in manifest (`relationships.requires` with `lib-wrapper`, removed system restriction).
- Documented broad system compatibility with primary testing and deep integration on Pathfinder 2e.
- Added comprehensive user manual in `docs/user-guide.md`.

## [1.0.1] - 2026-09-23

### Added

- UI preview screenshot in README documentation.
- Upgraded GitHub Actions workflow to runner actions (`checkout@v7`, `setup-node@v7`, `action-gh-release@v3`).
- Licensed under Apache-2.0.

## [1.0.0] - 2026-09-23

### Added

- Initial project release with TypeScript, Vite, Vitest, ESLint, and Prettier.
- In-person physical play dice roll interception for Foundry VTT v14.
- Pathfinder 2e Party actor and alliance detection.
- Fast keyboard-driven `PPDiceResolver` modal using `ApplicationV2`.
- Fortune & Misfortune trait/formula detection and visual badges.
- Sequential roll queue for multi-target saving throws.
- Chat card badge for manual rolls.
- Dice So Nice 3D dice animation synchronization.
- Automatic WSL-to-Windows Foundry synchronization.
