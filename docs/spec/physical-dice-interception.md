# Specification: Physical Dice Interception

## 1. Core Behavior

The module intercepts dice roll evaluation in Foundry VTT v14 to prompt the Game Master for physical dice results rolled by players around a physical gaming table.

## 2. Trigger Criteria

A roll prompts for manual fulfillment if and only if:

1. `pp-dice` is active (not toggled off).
2. The roll originates from a **Player Character** (Party member or player-owned character), OR the client setting `interceptGmRolls` is on (then NPC and actor-less GM rolls qualify too).
3. The roll is **Public** (`publicroll` or v14 `messageMode: "public"`), OR the client setting `interceptSecretRolls` is on (then secret / blind / GM-only / self rolls qualify too, including rolls evaluated with `options.allowInteractive === false`, which is how PF2e evaluates every blind roll, and PF2e/SF2e checks whose check context has a `messageMode` other than `"public"`, such as GM secret checks with `messageMode: "gm"`).
4. The roll is not **silent**: a pf2e-hud Recall Knowledge modifier-only check, i.e. a PF2e/SF2e check whose matched check context has `createMessage === false`, `messageMode === "blind"` and the `action:recall-knowledge` option (its die is never shown), is never intercepted, whatever the settings. Other `createMessage: false` checks (Craft, Repair, ...) use their die and stay interceptable.
5. The roll is not a non-interactive (`allowInteractive: false`) roll evaluated while `pp-dice` is resolving a parent roll, nor while core is enriching HTML (inline rolls of journals / descriptions) or running `Roll.simulate`.

When several PF2e/SF2e checks are in flight at once, a roll is matched to its check context by `roll.options.identifier` (and `type`, when both are defined), then by actor; with a single check in flight, that check is used.

Both settings are client-scoped, `config: true`, and default to `false`.

## 3. Automatic Bypass Criteria

A roll immediately evaluates via digital RNG without user prompting if:

1. The roll originates from an NPC, a GM-owned non-player actor, or has no actor, and `interceptGmRolls` is off.
2. The roll is **Secret / Blind** and `interceptSecretRolls` is off (`blindroll`, `gmroll`, v14 `messageMode` of `gm`, `blind`, or `self`, has the PF2e `secret` trait like Recall Knowledge or Stealth, is evaluated with `options.allowInteractive === false`, or its PF2e/SF2e check context has a `messageMode` other than `"public"`).
3. The GM presses `Escape` or `R`, presses `Enter` on an empty input, or clicks "Roll Digital" in the resolver popup (`Space` is suppressed to prevent pausing Foundry).
4. The user toggles `pp-dice` off via scene controls or shortcut (`Alt+P`).
5. The roll is an internal sub-roll belonging to a parent roll (`roll._root` is present), or is evaluated with `options.allowInteractive === false` while `pp-dice` is running the native evaluation of a roll it already resolved (physical values, digital choice or resolver error). An unrelated interactive roll evaluated meanwhile is still intercepted (it waits for the queue).
6. The roll is evaluated with `minimize` or `maximize` (preview rolls, e.g. damage min/max), which never need physical dice.
7. The roll is **silent**: PF2e/SF2e check context with `createMessage === false`, `messageMode === "blind"` and the `action:recall-knowledge` option (pf2e-hud Recall Knowledge modifier checks; checked in `ContextManager.shouldIntercept`, independent of both settings).
8. The roll is evaluated with `options.allowInteractive === false` inside a **no-prompt zone**: a call to `foundry.applications.ux.TextEditor.enrichHTML` (inline rolls such as `[[1d20]]` in journals and item descriptions) or `Roll.simulate`. Interactive rolls inside these calls are still intercepted.

### 3.5 Initiative Roll Interception

Initiative rolls initiated from the Combat Tracker or character sheets are selectively intercepted:

- **Player Character Initiative**: Intercepted when the combatant is associated with a player character (`actor.type === 'character'` or player-owned). Prompts the GM for physical dice results using the contextual title `<Actor Name> — Initiative`.
- **Automatic NPC Bypass**: Initiative rolls for NPCs (`actor.type === 'npc'`) automatically bypass the manual input resolver and resolve via digital RNG without any GM prompt.
- **Sequential Prompt Queue**: When multiple combatants roll initiative simultaneously (such as clicking "Roll All" or "Roll All PCs" in the Combat Tracker), prompt dialogs are processed sequentially in queue order without overlap or focus collisions.
- **System Coverage**:
  - **Pathfinder 2e (PF2e) & Starfinder 2e (SF2e)**: Intercepts `Check.roll` when `type === 'initiative'` or domain includes `'initiative'`, tracking active check context and resolving title as `"<Actor Name> — Initiative"`.
  - **Generic Foundry**: Wraps `Combatant.prototype.getInitiativeRoll` to tag rolls with combatant and actor references (`_actor`, `_combatant`, `options.type = 'initiative'`, `options.initiative = true`), ensuring player characters prompt for physical input and NPCs roll digitally.

## 4. Evaluation and Calculation

Injected values replace the raw die face results within the `DiceTerm` objects (`active: true`), without prematurely setting `_evaluated = true`. This preserves term state so Foundry's native modifier evaluation (`_evaluateModifiers()`) handles keep/drop (`kh`/`kl`) and other dice modifiers faithfully without bypass. Foundry's Abstract Syntax Tree (AST) and system modifiers (such as PF2e Multiple Attack Penalty, ability modifiers, and item bonuses) are computed on the resulting sum without modification to game logic.

If an error occurs while awaiting user input in the resolver, the system safely falls back to digital RNG. Every evaluation that follows a prompt (physical values, resolver error, or GM choosing digital) runs non-interactively (`allowInteractive: false`) and marks `pp-dice` as resolving, so non-interactive sub-rolls evaluated inside it (they inherit the parent's options) bypass interception instead of deadlocking on the prompt queue held by their parent. If native roll evaluation fails after values have been injected, errors bubble without retrying on mutated state.

## 5. Advanced Mechanics

### 5.1 Fortune & Misfortune (Advantage / Disadvantage)

When a check involves `2d20kh` (Fortune / keep-higher) or `2d20kl` (Misfortune / keep-lower):

- The input UI displays an explicit badge (`Fortune` / `Misfortune`).
- Input fields for both physical dice are prompted.
- Foundry's AST evaluator automatically retains the highest or lowest result per system rules via native `_evaluateModifiers` without modifier bypass.

### 5.2 Sequential Roll Queue

When multiple rolls trigger near-simultaneously (such as AoE saving throws for several party members):

- Rolls are queued sequentially.
- Dialogs open one after another without overlap or focus collisions.

### 5.3 Chat Log Badges & 3D Dice (Dice So Nice)

- Rolls fulfilled with physical dice receive a `FLAGS.PHYSICAL_ROLL` flag.
- When enabled, a `Physical` badge (rendered as `Physical` or `Dés physiques`) appears in the chat message header.
- When `animateDSN` is enabled and Dice So Nice is installed, 3D dice animate and land on the physical numbers entered.

## 6. Resolver Interaction & Keyboard Controls

The resolver dialog (`PPDiceResolverApp`) is designed for fast, non-blocking keyboard input:

- **Empty Input + Enter**: Pressing `Enter` while all inputs are empty triggers an immediate digital roll.
- **Numbers + Enter**: Pressing `Enter` with populated values submits the physical dice results.
- **Escape / 'R'**: Pressing `Escape` or `R`/`r` immediately triggers a digital roll, captured at both the input level and modal frame level even when input fields are focused.
- **Space Key Suppression**: The `Space` keydown event is captured and suppressed within the resolver dialog to avoid triggering Foundry's canvas pause toggle.
- **Shortcut Configuration**: The global toggle shortcut (`Alt+P` by default) is registered during the `init` hook and can be customized via Foundry's **Configure Controls** (`game.keybindings`).
