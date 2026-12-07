import { RollContextProvider, RollEvaluationContext } from './base';
import { isSecretRoll, isFortuneRoll, isMisfortuneRoll } from '../core/roll-helpers';
import { getPf2eActiveCheckContext } from '../core/interceptor';

// Option pf2e-hud puts on the per-skill checks it runs only to read each Recall Knowledge modifier
const RECALL_KNOWLEDGE_OPTION = 'action:recall-knowledge';

/**
 * A check whose die is never shown: pf2e-hud Recall Knowledge modifier-only checks
 * (no chat message, blind, recall-knowledge option). Other createMessage: false checks
 * (Craft, Repair, ...) still use their die and stay interceptable.
 */
function isSilentCheck(checkContext: any): boolean {
  if (!checkContext) return false;
  if (checkContext.createMessage !== false || checkContext.messageMode !== 'blind') return false;
  const opts = checkContext.options;
  if (opts instanceof Set) return opts.has(RECALL_KNOWLEDGE_OPTION);
  if (Array.isArray(opts)) return opts.includes(RECALL_KNOWLEDGE_OPTION);
  return false;
}

export class PF2eContextProvider implements RollContextProvider {
  name = 'pf2e';

  supports(): boolean {
    const sys = (globalThis as any).game?.system;
    return sys?.id === 'pf2e' || sys?.id === 'sf2e';
  }

  resolveContext(roll: any, options: Record<string, any> = {}): RollEvaluationContext | null {
    if (!this.supports()) return null;

    const game = (globalThis as any).game;
    const canvas = (globalThis as any).canvas;

    // 1. Identify Actor & Token
    let actor = roll.data?.actor ?? null;
    let token = roll.data?.token ?? null;

    if (!actor && roll.data?.token?.actor) {
      actor = roll.data.token.actor;
    }

    if (!actor && (roll as any)._actor) {
      actor = (roll as any)._actor;
      if (!token && (roll as any)._combatant?.token) {
        token = (roll as any)._combatant.token;
      }
    }

    // Check active check context from Check.roll wrapper (matched by roll identifier, then actor)
    const activeCheck = getPf2eActiveCheckContext(actor, roll);
    if (activeCheck && !(roll as any)._pf2eContext) {
      (roll as any)._pf2eContext = activeCheck;
    }
    if (!actor && activeCheck?.actor) {
      actor = activeCheck.actor;
      if (!token && activeCheck.token) {
        token = activeCheck.token;
      }
    }

    if (!actor && (roll as any)._pf2eContext?.actor) {
      actor = (roll as any)._pf2eContext.actor;
    }

    if (!actor && roll.options?.actor) {
      if (typeof roll.options.actor === 'string') {
        actor = game?.actors?.get(roll.options.actor) ?? null;
      } else {
        actor = roll.options.actor;
      }
    }

    if (!actor && roll.options?.origin?.actor) {
      const uuid = roll.options.origin.actor;
      actor = (globalThis as any).fromUuidSync?.(uuid) ?? null;
    }

    // Fallback to currently controlled token on canvas
    if (!actor && canvas?.tokens?.controlled?.length === 1) {
      token = canvas.tokens.controlled[0];
      actor = token.actor;
    }

    // Fallback to assigned user character (e.g. player client rolling from hotbar macro)
    if (!actor && game?.user?.character) {
      actor = game.user.character;
    }

    // Fallback: match item identifier or actor UUID
    if (!actor && typeof roll.options?.identifier === 'string') {
      const identifier = roll.options.identifier;
      if (identifier.startsWith('Actor.') || identifier.startsWith('Scene.')) {
        const doc = (globalThis as any).fromUuidSync?.(identifier);
        actor = doc?.actor ?? doc ?? null;
      } else {
        const itemId = identifier.split('.')[0];
        if (itemId) {
          actor =
            game?.actors?.find?.((a: any) =>
              typeof a.items?.has === 'function'
                ? a.items.has(itemId)
                : a.items?.some?.((i: any) => i?.id === itemId || i?._id === itemId)
            ) ?? null;
        }
      }
    }

    // Fallback: check open actor sheets in ui.windows
    if (!actor && (globalThis as any).ui?.windows) {
      const openSheet = Object.values((globalThis as any).ui.windows).find(
        (w: any) => w?.rendered && w?.actor
      ) as any;
      if (openSheet?.actor) {
        actor = openSheet.actor;
      }
    }

    // No context matched yet: re-query now that later fallbacks may have found the actor
    if (actor && !(roll as any)._pf2eContext) {
      const lateCheck = getPf2eActiveCheckContext(actor, roll);
      if (lateCheck) {
        (roll as any)._pf2eContext = lateCheck;
      }
    }
    const checkContext = (roll as any)._pf2eContext;

    // 2. Check Party & Player Membership
    const isPlayer = this.isPlayerActor(actor);

    // 3. Check Secrecy
    // PF2e evaluates GM secret checks with messageMode "gm" on the check context only
    const isSecret =
      this.isSecretRoll(roll, options) ||
      (typeof checkContext?.messageMode === 'string' && checkContext.messageMode !== 'public');

    // 4. Resolve Action
    let action = roll.options?.action ?? (roll as any)._pf2eContext?.action ?? null;
    if (
      !action &&
      (roll.options?.type === 'initiative' ||
        roll.options?.domains?.includes?.('initiative') ||
        (roll as any)._pf2eContext?.type === 'initiative' ||
        (roll as any)._pf2eContext?.domains?.includes?.('initiative'))
    ) {
      action = 'initiative';
    }

    // 5. Resolve Title / Action Label
    const title = this.resolveTitle(roll, actor);

    // 6. Fortune / Misfortune
    const isFortune = this.detectFortune(roll);
    const isMisfortune = this.detectMisfortune(roll);

    // 7. Silent checks: their die is never shown (pf2e-hud Recall Knowledge modifier rolls)
    const isSilent = isSilentCheck(checkContext);

    return {
      actor,
      token,
      isPlayer,
      isSecret,
      title,
      action: action ?? undefined,
      sourceSystem: game?.system?.id ?? 'pf2e',
      isFortune,
      isMisfortune,
      isSilent,
    };
  }

  isPlayerActor(actor: any): boolean {
    if (!actor) return false;

    const game = (globalThis as any).game;

    // Check active party members
    if (
      game?.actors?.party?.members?.some((m: any) => m?.uuid === actor?.uuid || m?.id === actor?.id)
    ) {
      return true;
    }

    // Check actor party set
    if (actor.parties && actor.parties.size > 0) {
      return true;
    }

    // Check alliance
    if (actor.system?.details?.alliance === 'party') {
      return true;
    }

    // Generic owner checks
    if (actor.hasPlayerOwner === true) {
      return true;
    }

    // Character type (supports GM in-person tabletop sessions and unassigned pregens)
    if (actor.type === 'character') {
      return true;
    }

    return false;
  }

  isSecretRoll(roll: any, options: Record<string, any> = {}): boolean {
    return isSecretRoll(roll, options);
  }

  detectFortune(roll: any): boolean {
    return isFortuneRoll(roll);
  }

  detectMisfortune(roll: any): boolean {
    return isMisfortuneRoll(roll);
  }

  resolveTitle(roll: any, actor: any, _item?: any, _options?: Record<string, any>): string {
    const isInitiative =
      roll?.options?.type === 'initiative' ||
      roll?.options?.domains?.includes?.('initiative') ||
      (roll as any)?._pf2eContext?.type === 'initiative' ||
      (roll as any)?._pf2eContext?.domains?.includes?.('initiative');

    if (isInitiative) {
      const actorName = actor?.name;
      return actorName ? `${actorName} — Initiative` : 'Initiative';
    }

    const parts: string[] = [];
    if (actor?.name) parts.push(actor.name);

    const action = roll?.options?.action || roll?.options?.type || roll?.options?.identifier;
    if (action) {
      parts.push(String(action));
    }

    return parts.length > 0 ? parts.join(' — ') : 'Roll';
  }
}
