# Physical Play Dice (`pp-dice`) — User Manual & Guide

Welcome to the user manual for **Physical Play Dice (`pp-dice`)**, a module built specifically for **in-person tabletop gaming sessions** with Foundry Virtual Tabletop v14.

---

## 1. Tabletop Concept & Philosophy

When playing tabletop RPGs around a physical table, many groups enjoy:

- The tactile sensation of rolling physical dice.
- Looking at a shared TV, monitor, or projector showing the battlemap without player HUDs or clutter (e.g. using [Monk's Common Display](https://foundryvtt.com/packages/monks-common-display)).
- Letting the GM operate Foundry VTT on a secondary screen to run encounters, measure distances, and track conditions.

Normally, clicking an attack or spell in Foundry triggers its digital random dice roller. Manually modifying numbers or typing raw chat formulas breaks game flow and loses system automation.

**`pp-dice` bridges the table and the virtual tabletop:**
Players roll their physical dice at the table. When the GM triggers an action (attack, save, skill, damage) in Foundry, a lightweight popup asks for the dice results. Foundry and Pathfinder 2e then calculate all modifiers, multiple attack penalties, criticals, and degrees of success automatically.

<p align="center">
  <img src="images/screenshot00.webp" alt="Physical Roll Input Dialog" width="600" />
</p>

---

## 2. Requirements & Installation

### Requirements

- **Foundry VTT**: Version 14 (Build 14.360+).
- **Game System**: System-agnostic (supports core Foundry rolls across any system; primarily tested and deeply optimized for Pathfinder 2e).
- **Required Module**: [`lib-wrapper`](https://foundryvtt.com/packages/lib-wrapper) (Foundry will automatically prompt to install/enable it).

### Installation via Manifest

1. In Foundry VTT, navigate to **Configuration and Setup** $\rightarrow$ **Add-on Modules**.
2. Click **Install Module**.
3. Paste the manifest link into the **Manifest URL** box:
   ```text
   https://github.com/ynsta/pp-dice/releases/latest/download/module.json
   ```
4. Click **Install**.
5. In your game world, enable **Physical Play Dice** in **Manage Modules**.

---

## 3. Recommended In-Person Setup

For the best in-person setup:

| Module                                                                            | Purpose                                                                                             |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **[Monk's Common Display](https://foundryvtt.com/packages/monks-common-display)** | Broadcasts a clean player view (no sidebar, no macros, no GM tools) to a shared TV or projector.    |
| **[Dice So Nice!](https://foundryvtt.com/packages/dice-so-nice)**                 | Simulates 3D physics dice on screen that land directly on the numbers rolled at the physical table. |

---

## 4. How It Works

### Player Character Detection

The module automatically identifies who is rolling:

- **Pathfinder 2e / Starfinder 2e**: Any character placed in the active Party sheet or allied with the party is treated as a player.
- **Other systems**: Any actor owned by a player, or of type `character`, is recognized as a player character.
- **Monsters & NPCs**: Roll digitally by default. Enable **Intercept GM / NPC Rolls** to enter physical dice for them too.

### Selective Interception Rules

```
                      ┌────────────────────────┐
                      │   Action / Roll Made   │
                      └───────────┬────────────┘
                                  │
        Player actor, or "Intercept GM / NPC Rolls" on?
                                  │
                 ┌────────────────┴────────────────┐
                 │ YES                             │ NO (NPC / Monster)
                 ▼                                 ▼
         Is Secret / Blind?                   Digital Roll
                 │                           (Standard Core RNG)
         ┌───────┴────────┐
         │ NO             │ YES
         ▼                ▼
    GM Input Modal   "Intercept Secret Rolls" on?
   (Physical Dice)        │
                  ┌───────┴────────┐
                  │ YES            │ NO
                  ▼                ▼
            GM Input Modal    Digital Roll
           (Physical Dice)   (Keeps Secret)
```

- **Public Player Rolls** (Attacks, Saves, Skills, Perception, Damage) $\rightarrow$ **Intercepted**. The GM dialog pops up immediately to enter physical dice.
- **Initiative**: Player character initiative from the Combat Tracker ("Roll All", "Roll PCs", or combatant d20) and character sheets is intercepted. Player prompts are queued in order; NPCs roll instantly unless GM / NPC interception is enabled.
- **Secret / Blind Rolls** (Recall Knowledge, Stealth, Secret Perception, Sense Motive) $\rightarrow$ **Digital by default**, so nobody accidentally reveals secret information. Enable **Intercept Secret Rolls** to roll them physically (behind the GM screen, for example). Also works with Recall Knowledge from the PF2e HUD module: one prompt for the d20 only.
- **NPC & Monster Rolls** $\rightarrow$ **Digital by default**. Enemy turns stay instant and automated unless **Intercept GM / NPC Rolls** is enabled.
- **Never intercepted**: inline rolls in journals and descriptions (`[[1d20]]`), and internal rolls a module makes only to compute modifiers.

### Settings

All settings are per client: set them on the GM's machine (**Game Settings** $\rightarrow$ **Configure Settings** $\rightarrow$ **Physical Play Dice**).

| Setting                    | Default | Effect                                                                 |
| -------------------------- | ------- | ---------------------------------------------------------------------- |
| Physical Dice Interception | On      | Master switch (also `Alt+P` and the toolbar button).                   |
| Intercept GM / NPC Rolls   | Off     | Also prompt for NPC rolls and GM rolls with no actor (e.g. `/r 1d20`). |
| Intercept Secret Rolls     | Off     | Also prompt for secret, blind, GM-only and self rolls.                 |
| Show Physical Roll Badge   | On      | Show the "Physical" badge on chat cards.                               |
| Animate 3D Dice            | On      | Dice So Nice animation landing on the entered result.                  |

A secret NPC roll needs both **Intercept GM / NPC Rolls** and **Intercept Secret Rolls**.

---

## 5. Using the Dice Input Dialog

When a roll is intercepted, the input dialog opens instantly:

1. **Immediate Focus**: The cursor is automatically placed in the primary die box. No mouse click needed.
2. **Keyboard Controls**:
   - **`Enter` (with numbers)**: Submit the entered physical values and complete the roll.
   - **`Enter` (on empty box)**: Instantly trigger digital roll without manual input.
   - **`Escape` or `R`** (or click **Roll Digital**): Skip manual input and roll digital dice instantly (works even when input fields are focused).
   - **`Space`**: Suppressed inside the dialog to prevent accidental canvas pausing while typing.
   - **`Tab`**: Jump to the next die when multiple dice are rolled (e.g. 2d6 damage).
3. **Multi-Die Rolls**: Spells and damage rolls with multiple dice provide individual input fields for each die.
4. **Safety Validation**: Entered values are validated against the die type (e.g. 1–20 for a d20, 1–6 for a d6) upon submission. Invalid inputs are highlighted with an alert, and results are safely clamped to the die's valid range.

### Fortune & Misfortune (Advantage / Disadvantage)

If a roll has the **Fortune** or **Misfortune** trait (or advantage / disadvantage):

- The dialog displays a badge: `Fortune (Take Higher)` / `Misfortune (Take Lower)` (or `Fortune (garder le meilleur)` / `Infortune (garder le pire)` in French).
- Two d20 fields are provided for the player's two physical dice.
- The system automatically keeps the appropriate die and calculates the outcome via Foundry's native dice modifier evaluation.

### Area of Effect (AoE) Spells & Sequential Rolls

When a fireball hits 4 party members, 4 saving throws trigger in sequence:

- `pp-dice` queues each roll in order.
- As soon as you confirm Player 1's roll, the dialog seamlessly moves to Player 2, then Player 3, etc.
- No overlapping popups or dropped rolls.

### Chat Log Badge

When a roll is completed using physical dice, a discrete **`Physical`** (or **`Dés physiques`**) badge appears on the chat card, confirming the roll came from the physical table.

---

## 6. Controls & Hotkeys

- **`Alt+P`**: Default global shortcut to toggle physical interception on or off anytime.
  - **Customizable**: Registered during module initialization (`init`). Go to **Game Settings (gear icon)** $\rightarrow$ **Configure Controls** $\rightarrow$ **Package Keybindings** $\rightarrow$ **Physical Play Dice** to bind this toggle to any preferred key combination.
- **Token Controls Toolbar**: A dice tool button in the Token Controls layer (left controls toolbar) allows one-click toggling with live visual status.

---

## 7. Troubleshooting & FAQ

#### The dialog does not open when a player rolls?

1. Verify that **Physical Play Dice** is enabled in **Manage Modules**.
2. Press `Alt+P` or check the toolbar icon to ensure interception is **Active**.
3. In Pathfinder 2e, make sure the player character is added to the active **Party** sheet.
4. Secret or blind roll? Those roll digitally unless **Intercept Secret Rolls** is enabled.

#### The dialog does not open for NPC or GM rolls?

Enable **Intercept GM / NPC Rolls** in the module settings (off by default).

#### PF2e HUD Recall Knowledge does not prompt?

Enable **Intercept Secret Rolls**, and select the character's token before rolling: PF2e HUD does not attach the actor to its d20, so `pp-dice` uses the selected token.

#### What if a player wants to roll digitally?

Press **`Escape`**, press **`R`**, press **`Enter` on an empty box**, or click **Roll Digital** in the dialog. The module will immediately roll digital dice instead.

#### Does 3D dice animation work?

Yes. If you have **Dice So Nice!** enabled, the 3D dice will roll across the screen and land on the exact physical values you entered.
