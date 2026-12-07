import { describe, it, expect, beforeEach } from 'vitest';
import { ContextManager } from '../src/core/context-manager';
import { PF2eContextProvider } from '../src/providers/pf2e';
import { GenericContextProvider } from '../src/providers/generic';
import { MODULE_ID, SETTINGS } from '../src/constants';
import { setPf2eActiveCheckContext, clearPf2eActiveCheckContext } from '../src/core/interceptor';

describe('ContextManager & Providers', () => {
  let contextManager: ContextManager;
  let mockGame: any;

  beforeEach(() => {
    mockGame = {
      system: { id: 'pf2e' },
      actors: {
        party: {
          members: [{ uuid: 'Actor.valeros', id: 'valeros' }],
        },
        get: (id: string) => (id === 'valeros' ? { id: 'valeros', name: 'Valeros' } : null),
      },
      settings: {
        get: (module: string, setting: string) => {
          if (module === MODULE_ID && setting === SETTINGS.ENABLED) return true;
          return null;
        },
      },
    };
    (globalThis as any).game = mockGame;
    (globalThis as any).canvas = { tokens: { controlled: [] } };

    contextManager = new ContextManager();
  });

  it('correctly identifies party member actor in PF2e', () => {
    const provider = new PF2eContextProvider();
    const actorInParty = {
      uuid: 'Actor.valeros',
      id: 'valeros',
      name: 'Valeros',
      parties: new Set(),
      hasPlayerOwner: false, // Even if GM account owns it without player user!
    };

    expect(provider.isPlayerActor(actorInParty)).toBe(true);
  });

  it('correctly identifies actor with alliance === "party" in PF2e', () => {
    const provider = new PF2eContextProvider();
    const actorWithAlliance = {
      uuid: 'Actor.custom',
      id: 'custom',
      name: 'Custom PC',
      system: { details: { alliance: 'party' } },
      parties: new Set(),
    };

    expect(provider.isPlayerActor(actorWithAlliance)).toBe(true);
  });

  it('does not identify NPC monster as player', () => {
    const provider = new PF2eContextProvider();
    const monsterActor = {
      uuid: 'Actor.goblin',
      id: 'goblin',
      name: 'Goblin Warrior',
      type: 'npc',
      hasPlayerOwner: false,
      system: { details: { alliance: 'opposition' } },
      parties: new Set(),
    };

    expect(provider.isPlayerActor(monsterActor)).toBe(false);
  });

  it('identifies character actor as player even if hasPlayerOwner is false (in-person play)', () => {
    const provider = new PF2eContextProvider();
    const characterActor = {
      uuid: 'Actor.pregen',
      id: 'pregen',
      name: 'Unowned Pregen',
      type: 'character',
      hasPlayerOwner: false,
      parties: new Set(),
    };

    expect(provider.isPlayerActor(characterActor)).toBe(true);
  });

  it('identifies secret rolls accurately (H4)', () => {
    const provider = new PF2eContextProvider();

    const publicRoll = { options: { domains: ['attack-roll'] } };
    expect(provider.isSecretRoll(publicRoll)).toBe(false);

    const secretTraitRoll = { options: { traits: ['secret', 'exploration'] } };
    expect(provider.isSecretRoll(secretTraitRoll)).toBe(true);

    const blindMessageRoll = { options: { messageMode: 'blind' } };
    expect(provider.isSecretRoll(blindMessageRoll)).toBe(true);

    const selfMessageRoll = { options: { messageMode: 'self' } };
    expect(provider.isSecretRoll(selfMessageRoll)).toBe(true);

    const nonInteractiveRoll = { options: {} };
    expect(provider.isSecretRoll(nonInteractiveRoll, { allowInteractive: false })).toBe(true);
  });

  it('detects fortune and misfortune traits/options in PF2e via terms and options (M5)', () => {
    const provider = new PF2eContextProvider();

    const normalRoll = {
      formula: '1d20+5',
      terms: [{ faces: 20, number: 1, modifiers: [] }],
      options: {},
    };
    expect(provider.detectFortune(normalRoll)).toBe(false);
    expect(provider.detectMisfortune(normalRoll)).toBe(false);

    // Flavour text with 'kh' does not trigger fortune (M5)
    const khopeshRoll = {
      formula: '1d20+5[khopesh]',
      terms: [{ faces: 20, number: 1, modifiers: [] }],
      options: {},
    };
    expect(provider.detectFortune(khopeshRoll)).toBe(false);

    const fortuneFormula = {
      formula: '2d20kh+5',
      terms: [{ faces: 20, number: 2, modifiers: ['kh'] }],
      options: {},
    };
    expect(provider.detectFortune(fortuneFormula)).toBe(true);

    const fortuneOption = { formula: '2d20+5', options: { rollTwice: 'keep-higher' } };
    expect(provider.detectFortune(fortuneOption)).toBe(true);

    const misfortuneFormula = {
      formula: '2d20kl+5',
      terms: [{ faces: 20, number: 2, modifiers: ['kl'] }],
      options: {},
    };
    expect(provider.detectMisfortune(misfortuneFormula)).toBe(true);

    const misfortuneOption = { formula: '2d20+5', options: { rollTwice: 'keep-lower' } };
    expect(provider.detectMisfortune(misfortuneOption)).toBe(true);
  });

  it('uses controlled token fallback for single selected token and recognizes character type without player owner', () => {
    const pcActor = {
      id: 'pc1',
      name: 'Player Fighter',
      hasPlayerOwner: false, // in-person play or unassigned pregen character
      type: 'character',
    };
    (globalThis as any).canvas = {
      tokens: {
        controlled: [{ actor: pcActor }],
      },
    };

    // Untargeted / standard roll (e.g. PF2e CheckRoll or GM roll with PC token selected)
    const rawRoll = {
      formula: '1d20+3',
      data: {},
      options: { type: 'attack-roll' },
    };

    mockGame.system.id = 'pf2e';
    const pf2eProvider = new PF2eContextProvider();
    const pf2eCtx = pf2eProvider.resolveContext(rawRoll);
    expect(pf2eCtx?.actor).toBe(pcActor);
    expect(pf2eCtx?.isPlayer).toBe(true);

    mockGame.system.id = 'dnd5e';
    const genericProvider = new GenericContextProvider();
    const genericCtx = genericProvider.resolveContext(rawRoll);
    expect(genericCtx.actor).toBe(pcActor);
    expect(genericCtx.isPlayer).toBe(true);
  });

  it('does not treat NPC controlled tokens as players', () => {
    const npcActor = {
      id: 'npc1',
      name: 'Goblin Warrior',
      hasPlayerOwner: false,
      type: 'npc',
    };
    (globalThis as any).canvas = {
      tokens: {
        controlled: [{ actor: npcActor }],
      },
    };

    const rawRoll = {
      formula: '1d20+2',
      data: {},
      options: {},
    };

    mockGame.system.id = 'pf2e';
    const pf2eProvider = new PF2eContextProvider();
    const pf2eCtx = pf2eProvider.resolveContext(rawRoll);
    expect(pf2eCtx?.isPlayer).toBe(false);

    mockGame.system.id = 'dnd5e';
    const genericProvider = new GenericContextProvider();
    const genericCtx = genericProvider.resolveContext(rawRoll);
    expect(genericCtx.isPlayer).toBe(false);
  });

  it('does not use controlled token fallback when multiple or zero tokens are selected', () => {
    (globalThis as any).canvas = {
      tokens: {
        controlled: [{ actor: { type: 'character' } }, { actor: { type: 'character' } }],
      },
    };

    const rawRoll = { formula: '1d20', data: {}, options: {} };

    mockGame.system.id = 'pf2e';
    const pf2eProvider = new PF2eContextProvider();
    expect(pf2eProvider.resolveContext(rawRoll)?.actor).toBeNull();
    expect(pf2eProvider.resolveContext(rawRoll)?.isPlayer).toBe(false);

    (globalThis as any).canvas.tokens.controlled = [];
    expect(pf2eProvider.resolveContext(rawRoll)?.actor).toBeNull();
    expect(pf2eProvider.resolveContext(rawRoll)?.isPlayer).toBe(false);
  });

  it('resolves actor via PF2e item identifier when no token is controlled', () => {
    (globalThis as any).canvas = { tokens: { controlled: [] } };
    const ezrenActor = {
      id: 'ezren1',
      name: 'Ezren',
      type: 'character',
      items: new Map([['staff123', { id: 'staff123', name: 'Staff' }]]),
    };
    mockGame.actors = [ezrenActor];
    mockGame.actors.find = (fn: any) =>
      mockGame.actors.find ? Array.from(mockGame.actors).find(fn) : null;

    mockGame.system.id = 'pf2e';
    const pf2eProvider = new PF2eContextProvider();
    const strikeRoll = {
      formula: '1d20+3',
      data: {},
      options: {
        type: 'attack-roll',
        identifier: 'staff123.staff.melee',
      },
    };

    const ctx = pf2eProvider.resolveContext(strikeRoll);
    expect(ctx?.actor).toBe(ezrenActor);
    expect(ctx?.isPlayer).toBe(true);
  });

  it('resolves actor via open sheet in ui.windows when no token is controlled', () => {
    (globalThis as any).canvas = { tokens: { controlled: [] } };
    const sheetActor = {
      id: 'sheetActor1',
      name: 'Valeros',
      type: 'character',
    };
    (globalThis as any).ui = {
      windows: {
        123: { rendered: true, actor: sheetActor },
      },
    };

    mockGame.system.id = 'pf2e';
    const pf2eProvider = new PF2eContextProvider();
    const roll = { formula: '1d20', data: {}, options: {} };

    const ctx = pf2eProvider.resolveContext(roll);
    expect(ctx?.actor).toBe(sheetActor);
    expect(ctx?.isPlayer).toBe(true);
  });

  it('shouldIntercept returns true only for public player rolls', () => {
    const playerRoll = {
      data: {
        actor: {
          uuid: 'Actor.valeros',
          id: 'valeros',
          name: 'Valeros',
          hasPlayerOwner: true,
        },
      },
      options: {
        action: 'strike',
      },
    };

    const result = contextManager.shouldIntercept(playerRoll);
    expect(result.intercept).toBe(true);
    expect(result.context.isPlayer).toBe(true);
    expect(result.context.isSecret).toBe(false);

    // Secret roll test
    const secretPlayerRoll = {
      ...playerRoll,
      options: {
        action: 'recall-knowledge',
        domains: ['secret'],
      },
    };
    const secretResult = contextManager.shouldIntercept(secretPlayerRoll);
    expect(secretResult.intercept).toBe(false);
    expect(secretResult.context.isSecret).toBe(true);

    // NPC roll test
    const npcRoll = {
      data: {
        actor: {
          uuid: 'Actor.dragon',
          id: 'dragon',
          name: 'Red Dragon',
          type: 'npc',
          hasPlayerOwner: false,
        },
      },
      options: {},
    };
    const npcResult = contextManager.shouldIntercept(npcRoll);
    expect(npcResult.intercept).toBe(false);
    expect(npcResult.context.isPlayer).toBe(false);
  });

  describe('shouldIntercept GM and secret settings', () => {
    beforeEach(() => {
      // Drop globals leaked by earlier tests so actor-less rolls stay actor-less.
      delete (globalThis as any).ui;
    });

    const setSettings = (overrides: Record<string, boolean>) => {
      mockGame.settings.get = (module: string, setting: string) => {
        if (module !== MODULE_ID) return null;
        if (setting in overrides) return overrides[setting];
        if (setting === SETTINGS.ENABLED) return true;
        return false;
      };
    };
    const npcRoll = () => ({
      data: {
        actor: { uuid: 'Actor.dragon', id: 'dragon', name: 'Red Dragon', type: 'npc' },
      },
      options: {},
    });
    const playerRoll = (options: Record<string, any> = {}) => ({
      data: {
        actor: { uuid: 'Actor.valeros', id: 'valeros', name: 'Valeros', hasPlayerOwner: true },
      },
      options,
    });
    const secretOptions = { action: 'recall-knowledge', domains: ['secret'] };

    it('intercepts NPC rolls only with interceptGmRolls', () => {
      setSettings({});
      expect(contextManager.shouldIntercept(npcRoll()).intercept).toBe(false);
      setSettings({ [SETTINGS.INTERCEPT_GM_ROLLS]: true });
      expect(contextManager.shouldIntercept(npcRoll()).intercept).toBe(true);
    });

    it('intercepts actor-less rolls with interceptGmRolls', () => {
      const roll = { formula: '1d20', data: {}, options: {} };
      setSettings({});
      expect(contextManager.shouldIntercept(roll).intercept).toBe(false);
      setSettings({ [SETTINGS.INTERCEPT_GM_ROLLS]: true });
      expect(contextManager.shouldIntercept(roll).intercept).toBe(true);
    });

    it('intercepts secret player rolls only with interceptSecretRolls', () => {
      setSettings({});
      expect(contextManager.shouldIntercept(playerRoll(secretOptions)).intercept).toBe(false);
      setSettings({ [SETTINGS.INTERCEPT_SECRET_ROLLS]: true });
      expect(contextManager.shouldIntercept(playerRoll(secretOptions)).intercept).toBe(true);
    });

    it('requires both settings for secret NPC rolls', () => {
      const roll = { ...npcRoll(), options: secretOptions };
      setSettings({ [SETTINGS.INTERCEPT_GM_ROLLS]: true });
      expect(contextManager.shouldIntercept(roll).intercept).toBe(false);
      setSettings({ [SETTINGS.INTERCEPT_SECRET_ROLLS]: true });
      expect(contextManager.shouldIntercept(roll).intercept).toBe(false);
      setSettings({
        [SETTINGS.INTERCEPT_GM_ROLLS]: true,
        [SETTINGS.INTERCEPT_SECRET_ROLLS]: true,
      });
      expect(contextManager.shouldIntercept(roll).intercept).toBe(true);
    });

    it('does not intercept allowInteractive false rolls without interceptSecretRolls', () => {
      setSettings({ [SETTINGS.INTERCEPT_GM_ROLLS]: true });
      expect(
        contextManager.shouldIntercept(playerRoll(), { allowInteractive: false }).intercept
      ).toBe(false);
      expect(contextManager.shouldIntercept(npcRoll(), { allowInteractive: false }).intercept).toBe(
        false
      );
    });

    it('intercepts allowInteractive false (blind) player rolls with interceptSecretRolls', () => {
      setSettings({ [SETTINGS.INTERCEPT_SECRET_ROLLS]: true });
      const result = contextManager.shouldIntercept(playerRoll(), { allowInteractive: false });
      expect(result.intercept).toBe(true);
      expect(result.context.isSecret).toBe(true);
      // NPC blind rolls still need interceptGmRolls as well
      expect(contextManager.shouldIntercept(npcRoll(), { allowInteractive: false }).intercept).toBe(
        false
      );
      setSettings({
        [SETTINGS.INTERCEPT_GM_ROLLS]: true,
        [SETTINGS.INTERCEPT_SECRET_ROLLS]: true,
      });
      expect(contextManager.shouldIntercept(npcRoll(), { allowInteractive: false }).intercept).toBe(
        true
      );
    });

    const recallKnowledgeOptions = () => new Set(['action:recall-knowledge', 'secret']);

    it('never intercepts silent pf2e-hud Recall Knowledge checks, even with both settings on', () => {
      setSettings({
        [SETTINGS.INTERCEPT_GM_ROLLS]: true,
        [SETTINGS.INTERCEPT_SECRET_ROLLS]: true,
      });
      const roll: any = playerRoll(secretOptions);
      roll._pf2eContext = {
        createMessage: false,
        messageMode: 'blind',
        options: recallKnowledgeOptions(),
      };
      const result = contextManager.shouldIntercept(roll, { allowInteractive: false });
      expect(result.intercept).toBe(false);
      expect(result.context.isSilent).toBe(true);
    });

    it('flags silent rolls from the active PF2e check context (options as array)', () => {
      setSettings({
        [SETTINGS.INTERCEPT_GM_ROLLS]: true,
        [SETTINGS.INTERCEPT_SECRET_ROLLS]: true,
      });
      const checkContext = {
        createMessage: false,
        messageMode: 'blind',
        skipDialog: true,
        options: ['action:recall-knowledge'],
      };
      setPf2eActiveCheckContext(checkContext);
      try {
        const result = contextManager.shouldIntercept(playerRoll(), { allowInteractive: false });
        expect(result.intercept).toBe(false);
        expect(result.context.isSilent).toBe(true);
      } finally {
        clearPf2eActiveCheckContext(checkContext);
      }
    });

    it('resolves every parallel pf2e-hud check sharing one identifier to a silent context', () => {
      setSettings({
        [SETTINGS.INTERCEPT_GM_ROLLS]: true,
        [SETTINGS.INTERCEPT_SECRET_ROLLS]: true,
      });
      const actor = mockGame.actors.party.members[0];
      const contexts = ['arcana', 'nature', 'religion', 'society'].map((skill) => ({
        actor,
        identifier: 'Actor.valeros',
        type: 'skill-check',
        skill,
        createMessage: false,
        messageMode: 'blind',
        skipDialog: true,
        options: recallKnowledgeOptions(),
      }));
      contexts.forEach((ctx) => setPf2eActiveCheckContext(ctx));
      try {
        for (let i = 0; i < contexts.length; i++) {
          // PF2e CheckRoll: empty roll data, identifier/type copied into roll options
          const roll: any = {
            formula: '1d20+7',
            data: {},
            options: { identifier: 'Actor.valeros', type: 'skill-check' },
          };
          const result = contextManager.shouldIntercept(roll, { allowInteractive: false });
          expect(result.context.isSilent).toBe(true);
          expect(result.intercept).toBe(false);
        }
      } finally {
        clearPf2eActiveCheckContext();
      }
    });

    it('intercepts Craft-like createMessage: false checks that are not blind', () => {
      setSettings({});
      const roll: any = playerRoll({ action: 'craft' });
      roll._pf2eContext = {
        createMessage: false,
        messageMode: 'public',
        options: new Set(['action:craft']),
      };
      const result = contextManager.shouldIntercept(roll);
      expect(result.intercept).toBe(true);
      expect(result.context.isSilent).toBeFalsy();
    });

    it('intercepts blind createMessage: false checks without the recall-knowledge option', () => {
      setSettings({ [SETTINGS.INTERCEPT_SECRET_ROLLS]: true });
      const roll: any = playerRoll();
      roll._pf2eContext = {
        createMessage: false,
        messageMode: 'blind',
        options: new Set(['action:repair']),
      };
      const result = contextManager.shouldIntercept(roll, { allowInteractive: false });
      expect(result.intercept).toBe(true);
      expect(result.context.isSilent).toBeFalsy();
      expect(result.context.isSecret).toBe(true);
    });

    it('treats GM secret checks (context messageMode "gm") as secret', () => {
      const roll: any = playerRoll({ action: 'sense-motive' });
      roll._pf2eContext = { createMessage: true, messageMode: 'gm' };
      setSettings({});
      const off = contextManager.shouldIntercept(roll);
      expect(off.intercept).toBe(false);
      expect(off.context.isSecret).toBe(true);
      setSettings({ [SETTINGS.INTERCEPT_SECRET_ROLLS]: true });
      expect(contextManager.shouldIntercept(roll).intercept).toBe(true);
    });

    it('does not flag checks that create a message as silent', () => {
      setSettings({ [SETTINGS.INTERCEPT_SECRET_ROLLS]: true });
      const roll: any = playerRoll(secretOptions);
      roll._pf2eContext = { createMessage: true };
      const result = contextManager.shouldIntercept(roll);
      expect(result.intercept).toBe(true);
      expect(result.context.isSilent).toBeFalsy();
    });

    it('never intercepts when module disabled', () => {
      setSettings({
        [SETTINGS.ENABLED]: false,
        [SETTINGS.INTERCEPT_GM_ROLLS]: true,
        [SETTINGS.INTERCEPT_SECRET_ROLLS]: true,
      });
      expect(contextManager.shouldIntercept(playerRoll()).intercept).toBe(false);
      expect(contextManager.shouldIntercept(npcRoll()).intercept).toBe(false);
    });
  });

  it('generic provider falls back correctly when not in PF2e', () => {
    mockGame.system.id = 'dnd5e';
    const generic = new GenericContextProvider();

    const pc = { hasPlayerOwner: true, name: 'Fighter' };
    const pcRoll = { data: { actor: pc }, options: { rollMode: 'publicroll' } };
    const ctx = generic.resolveContext(pcRoll);
    expect(ctx.isPlayer).toBe(true);
    expect(ctx.isSecret).toBe(false);

    const gmRoll = { data: { actor: pc }, options: { rollMode: 'gmroll' } };
    const gmCtx = generic.resolveContext(gmRoll);
    expect(gmCtx.isSecret).toBe(true);

    // Advantage / Disadvantage in generic provider
    const advRoll = {
      data: { actor: pc },
      terms: [{ faces: 20, number: 2, modifiers: ['kh'] }],
    };
    const advCtx = generic.resolveContext(advRoll);
    expect(advCtx.isFortune).toBe(true);
    expect(advCtx.isMisfortune).toBe(false);
  });
});
