# Architecture: `pp-dice`

## Overview

`pp-dice` bridges physical tabletop dice rolling with Foundry VTT's automated math engine.

```mermaid
flowchart TD
    Trigger["Roll Triggered in Foundry\n(Check / Strike / Save / Damage / Initiative)"] --> Eval["Roll.prototype._evaluate()"]
    Eval --> Hook["libWrapper / InterceptorEngine"]
    Hook --> CheckActive{"Module Enabled?"}
    CheckActive -- No --> RNG["Native Digital RNG"]
    CheckActive -- Yes --> Ctx["ContextManager\n(PF2eProvider / GenericProvider)"]
    Ctx --> CheckPlayer{"Actor is Player / Party?"}
    CheckPlayer -- "No (NPC/GM)" --> RNG
    CheckPlayer -- "Yes (PC)" --> CheckSecret{"Roll is Secret / Blind?"}
    CheckSecret -- "Yes (blindroll / gmroll / secret trait)" --> RNG
    CheckSecret -- "No (Public Roll)" --> Queue["Sequential Roll Queue"]
    Queue --> Resolver["PPDiceResolver (ApplicationV2)"]
    Resolver --> Choice{"User Action"}
    Choice -- "Enter Numbers + Submit" --> Inject["Inject Physical Results into DiceTerms"]
    Choice -- "Esc / R / Empty Enter / Click Digital" --> RNG
    Inject --> Finalize["Native AST Evaluation\nModifiers, Degree of Success, Chat Card"]
```

## Subsystem Architecture

### 1. Context Resolution (`src/core/context-manager.ts`)

- Pluggable architecture implementing `RollContextProvider` with lazy provider registration to decouple module dependency order.
- **`PF2eContextProvider`**:
  - Direct integration with PF2e Party: `game.actors.party.members`, `actor.parties`, and `actor.system.details.alliance === "party"`.
  - Actor resolution hierarchy: roll data actor/token -> active check context (`getPf2eActiveCheckContext(actor, roll)`; re-queried with the final actor after all fallbacks when nothing matched first) -> Actor/Scene UUID from `roll.options.identifier` via `fromUuidSync` -> controlled token -> assigned character -> item identifier -> open sheet in `ui.windows`.
  - Secrecy inspection: checks `roll.options.domains`, `roll.options.traits` for `"secret"`, message modes (`"blind"`, `"gm"`, `"self"`), `options.allowInteractive === false` (PF2e blind rolls), and the matched check context `messageMode` (anything but `"public"`, e.g. `"gm"` for GM secret checks, which PF2e does not copy into the roll options).
  - Silent check detection: `isSilent` is set only when the matched check context (`roll._pf2eContext`) has `createMessage === false`, `messageMode === "blind"` and `options` (Set or array) containing `"action:recall-knowledge"` (pf2e-hud Recall Knowledge modifier-only checks); `ContextManager.shouldIntercept` never intercepts silent rolls. Craft / Repair and other `createMessage: false` checks are not silent.
  - Fortune/Misfortune inspection: checks `roll.options.rollTwice` and `DiceTerm.modifiers` (`kh`/`kl`) on d20 terms.
  - Initiative detection: resolves title as `"<Actor Name> — Initiative"` and tags `action: "initiative"`.
- **`GenericContextProvider`**:
  - Fallback inspecting `actor.hasPlayerOwner`, `actor.type === "character"`, and `roll.options.rollMode` / `messageMode`.
  - Initiative resolution via tagged `(roll as any)._actor` or `(roll as any)._combatant?.actor`.

### 2. Interception & Queue Engine (`src/core/interceptor.ts`)

- Wraps `Roll.prototype._evaluate` via `libWrapper` with fallback monkey-patch.
- **Initiative Wrappers**:
  - Wraps `Combatant.prototype.getInitiativeRoll` to enrich returned roll with `_actor`, `_combatant`, and `options.type = "initiative"`.
  - Wraps `(game.pf2e ?? game.sf2e).Check.roll` to preserve active check context during evaluation (a list of in-flight contexts: each call pushes its own and removes exactly that one when done; with several in flight, lookup matches by `roll.options.identifier`, plus `type` when both are defined, which PF2e copies from the check context into the roll options, then by actor `uuid`/`id`; parallel checks of one actor share the identifier `actor.uuid`, so any of them fits) and populate `context.identifier` with `context.actor.uuid`.
  - Registered idempotently on both `init` and `ready` hooks to defend against late-initializing systems.
- **Sub-Roll Bypass**: Bypasses rolls with `_root` set to avoid prompting for internal sub-rolls.
- **Re-entrancy Bypass (`resolvingDepth`)**: Module-level counter incremented around every `wrapped(...)` call made after a prompt (physical path, digital fallback, resolver error) and decremented in `finally`. While it is above zero, `interceptRollEvaluation` evaluates rolls with `options.allowInteractive === false` natively, so sub-rolls of a roll being resolved (they inherit its non-interactive options) never wait on the queue slot held by their parent; unrelated interactive rolls are still intercepted and queued.
- **No-Prompt Zones (`noPromptDepth`, `registerNoPromptZones`)**: Wraps the static async `foundry.applications.ux.TextEditor.enrichHTML` and `Roll.simulate` (libWrapper `WRAPPER`, else monkey-patch guarded by `_ppDiceWrapped`; registered in `init` next to `registerInterception`, skipped when a target is missing) to increment a counter, decremented in `finally`. While it is above zero, rolls with `options.allowInteractive === false` (inline rolls being enriched, simulations) are evaluated natively.
- **Sequential Promise Queue (`queueChain`)**: Prevents overlapping modals when multiple checks or initiatives trigger simultaneously ("Roll All PCs" / AoE saves).
- **Term Injection (`applyPhysicalResults`)**: Replaces `results` array on target `DiceTerm` instances with active results (leaving `_evaluated` for Foundry's native modifier evaluation), and passes `allowInteractive: false` to the wrapped evaluation.

### 3. User Interface (`src/ui/pp-dice-resolver.ts`)

- Implemented with Foundry v14 **`foundry.applications.api.ApplicationV2`** and `HandlebarsApplicationMixin`.
- Keyboard-first interaction:
  - First die input focused on render.
  - `Enter` (with numbers): Submit physical values.
  - Press `Escape`, `R`, `Enter` on an empty input, or click "Roll Digital": Immediate RNG fallback.
  - `Space`: Suppressed inside the dialog to prevent accidental canvas pausing while typing.
- Header display with token/actor art, action name, formula, and Fortune/Misfortune badges.

### 4. Integration Hooks (`src/main.ts` & `src/ui/controls.ts`)

- **Keybinding & Scene Controls**: `Alt+P` or token control toggle to enable/disable module on the fly.
- **Chat Badge**: Hooks `renderChatMessageHTML` to display a `Physical` (or `Dés physiques`) badge on rolls carrying `FLAGS.PHYSICAL_ROLL`.
- **Dice So Nice (DSN)**: Physical rolls trigger 3D dice landing on the entered numbers (can be toggled in settings).
