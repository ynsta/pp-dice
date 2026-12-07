import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  extractDiceTerms,
  applyPhysicalResults,
  interceptRollEvaluation,
  registerInitiativeInterception,
  getPf2eActiveCheckContext,
  setPf2eActiveCheckContext,
  clearPf2eActiveCheckContext,
  getResolvingDepth,
  getNoPromptDepth,
  registerNoPromptZones,
} from '../src/core/interceptor';
import { contextManager } from '../src/core/context-manager';
import { PPDiceResolver } from '../src/ui/pp-dice-resolver';
import { FLAGS, MODULE_ID, SETTINGS } from '../src/constants';

describe('Dice Interceptor Engine', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts dice terms recursively from roll terms', () => {
    const terms = [
      { faces: 20, number: 1 },
      { operator: '+' },
      { number: 4 },
      {
        dice: [
          { faces: 6, number: 2 },
          { faces: 8, number: 1 },
        ],
      },
    ];

    const extracted = extractDiceTerms(terms);
    expect(extracted.length).toBe(3);
    expect(extracted.map((t) => t.faces)).toEqual([20, 6, 8]);
  });

  it('applies physical results into DiceTerm results array without setting _evaluated', () => {
    const d20Term: any = { faces: 20, number: 1, id: 'd20' };
    const d6Term: any = { faces: 6, number: 2, id: 'd6' };

    const valuesMap = new Map();
    valuesMap.set(d20Term, [17]);
    valuesMap.set(d6Term, [4, 5]);

    applyPhysicalResults([d20Term, d6Term], valuesMap);

    expect(d20Term._evaluated).toBeUndefined();
    expect(d20Term.results).toEqual([{ result: 17, active: true }]);

    expect(d6Term._evaluated).toBeUndefined();
    expect(d6Term.results).toEqual([
      { result: 4, active: true },
      { result: 5, active: true },
    ]);
  });

  it('clamps values to [1, term.faces] and floors decimals in applyPhysicalResults (M1)', () => {
    const d20Term: any = { faces: 20, number: 1, id: 'd20' };
    const d6Term: any = { faces: 6, number: 3, id: 'd6' };

    const valuesMap = new Map();
    valuesMap.set(d20Term, [99]);
    valuesMap.set(d6Term, [-5, 0, 4.8]);

    applyPhysicalResults([d20Term, d6Term], valuesMap);

    expect(d20Term.results).toEqual([{ result: 20, active: true }]);
    expect(d6Term.results).toEqual([
      { result: 1, active: true },
      { result: 1, active: true },
      { result: 4, active: true },
    ]);
  });

  it('allows Foundry modifier evaluation for keep-highest (2d20kh) without premature _evaluated flag', async () => {
    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false, title: 'Advantage Roll' },
    });

    const d20Term: any = {
      faces: 20,
      number: 2,
      modifiers: ['kh'],
      results: [],
      _evaluated: undefined,
    };
    const mockRoll: any = { formula: '2d20kh', terms: [d20Term] };

    const valuesMap = new Map();
    valuesMap.set(d20Term, [12, 18]);

    vi.spyOn(PPDiceResolver.prototype, 'awaitInput').mockResolvedValue({
      isDigital: false,
      values: valuesMap,
    });

    const mockWrapped = vi.fn().mockImplementation(async (opts) => {
      expect(opts.allowInteractive).toBe(false);
      // Verify term has physical results but _evaluated is NOT set to true prematurely
      expect(d20Term._evaluated).toBeUndefined();
      expect(d20Term.results).toEqual([
        { result: 12, active: true },
        { result: 18, active: true },
      ]);

      // Simulate Foundry's DiceTerm._evaluateModifiers() & _evaluateAsync()
      // Lower die 12 is marked inactive, kept die 18 stays active
      d20Term.results[0].active = false;
      d20Term._evaluated = true;
      return { total: 18, evaluated: true };
    });

    const result = await interceptRollEvaluation(mockRoll, mockWrapped);

    expect(result.total).toBe(18);
    expect(d20Term._evaluated).toBe(true);
    expect(d20Term.results[0].active).toBe(false);
    expect(d20Term.results[1].active).toBe(true);
    expect(mockRoll.options[FLAGS.PHYSICAL_ROLL]).toBe(true);
    expect(mockWrapped).toHaveBeenCalledOnce();
  });

  it('bypasses interception when shouldIntercept is false', async () => {
    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: false,
      context: { isPlayer: false, isSecret: false },
    });

    const mockWrapped = vi.fn().mockResolvedValue('normal-roll-result');
    const mockRoll = { formula: '1d20+4', terms: [{ faces: 20, number: 1 }] };

    const result = await interceptRollEvaluation(mockRoll, mockWrapped, { allowInteractive: true });

    expect(result).toBe('normal-roll-result');
    expect(mockWrapped).toHaveBeenCalledWith({ allowInteractive: true });
  });

  it('injects physical values, sets physical flag, and calls wrapped with allowInteractive: false', async () => {
    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false, title: 'Valeros — Strike' },
    });

    const d20Term: any = { faces: 20, number: 1 };
    const mockRoll: any = { formula: '1d20+4', terms: [d20Term] };

    const valuesMap = new Map();
    valuesMap.set(d20Term, [19]);

    vi.spyOn(PPDiceResolver.prototype, 'awaitInput').mockResolvedValue({
      isDigital: false,
      values: valuesMap,
    });

    const mockWrapped = vi.fn().mockImplementation(async (opts) => {
      expect(opts.allowInteractive).toBe(false);
      return { total: 23, evaluated: true };
    });

    const result = await interceptRollEvaluation(mockRoll, mockWrapped);

    expect(d20Term.results).toEqual([{ result: 19, active: true }]);
    expect(mockRoll.options[FLAGS.PHYSICAL_ROLL]).toBe(true);
    expect(result.total).toBe(23);
    expect(mockWrapped).toHaveBeenCalled();
  });

  it('falls back to wrapped RNG if user selected digital roll', async () => {
    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false },
    });

    const d20Term: any = { faces: 20, number: 1 };
    const mockRoll: any = { formula: '1d20+4', terms: [d20Term] };

    vi.spyOn(PPDiceResolver.prototype, 'awaitInput').mockResolvedValue({
      isDigital: true,
    });

    const mockWrapped = vi.fn().mockResolvedValue('digital-fallback-result');
    const result = await interceptRollEvaluation(mockRoll, mockWrapped, { customOpt: true });

    expect(result).toBe('digital-fallback-result');
    expect(mockWrapped).toHaveBeenCalledWith({ customOpt: true, allowInteractive: false });
    expect(d20Term._evaluated).toBeUndefined();
    expect(mockRoll.options?.[FLAGS.PHYSICAL_ROLL]).toBeUndefined();
  });

  it('bypasses interception for minimize/maximize preview rolls', async () => {
    const spy = vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false },
    });
    const mockRoll: any = { formula: '1d20', terms: [{ faces: 20, number: 1 }] };

    for (const opts of [{ minimize: true }, { maximize: true }]) {
      const mockWrapped = vi.fn().mockResolvedValue('preview');
      const result = await interceptRollEvaluation(mockRoll, mockWrapped, opts);
      expect(result).toBe('preview');
      expect(mockWrapped).toHaveBeenCalledWith(opts);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('processes sequential roll requests in order without collision', async () => {
    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false },
    });

    const order: number[] = [];

    const roll1: any = { formula: '1d20', terms: [{ faces: 20, number: 1 }] };
    const roll2: any = { formula: '1d20', terms: [{ faces: 20, number: 1 }] };

    let callCount = 0;
    vi.spyOn(PPDiceResolver.prototype, 'awaitInput').mockImplementation(async () => {
      callCount++;
      const currentCall = callCount;
      // Simulate delay for first roll
      await new Promise((r) => setTimeout(r, currentCall === 1 ? 20 : 5));
      order.push(currentCall);
      return { isDigital: true };
    });

    const p1 = interceptRollEvaluation(roll1, vi.fn());
    const p2 = interceptRollEvaluation(roll2, vi.fn());

    await Promise.all([p1, p2]);

    expect(order).toEqual([1, 2]);
  });

  it('falls back to wrapped RNG when resolver rejects / throws', async () => {
    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false },
    });

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d20Term: any = { faces: 20, number: 1 };
    const mockRoll: any = { formula: '1d20+4', terms: [d20Term] };

    vi.spyOn(PPDiceResolver.prototype, 'awaitInput').mockRejectedValue(
      new Error('Resolver dialog error')
    );

    const mockWrapped = vi.fn().mockResolvedValue('digital-fallback-result');
    const result = await interceptRollEvaluation(mockRoll, mockWrapped, { customOpt: 'abc' });

    expect(result).toBe('digital-fallback-result');
    expect(mockWrapped).toHaveBeenCalledWith({ customOpt: 'abc', allowInteractive: false });
    expect(consoleSpy).toHaveBeenCalled();
    expect(mockRoll.options?.[FLAGS.PHYSICAL_ROLL]).toBeUndefined();
  });

  it('does not re-invoke wrapped on mutated state if native evaluation throws', async () => {
    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false },
    });

    const d20Term: any = { faces: 20, number: 1 };
    const mockRoll: any = { formula: '1d20+4', terms: [d20Term] };

    const valuesMap = new Map();
    valuesMap.set(d20Term, [15]);

    vi.spyOn(PPDiceResolver.prototype, 'awaitInput').mockResolvedValue({
      isDigital: false,
      values: valuesMap,
    });

    const mockWrapped = vi.fn().mockRejectedValue(new Error('Native evaluation syntax failure'));

    await expect(interceptRollEvaluation(mockRoll, mockWrapped)).rejects.toThrow(
      'Native evaluation syntax failure'
    );

    // Ensure wrapped was only called once with physical flags, not retried
    expect(mockWrapped).toHaveBeenCalledOnce();
    expect(mockWrapped).toHaveBeenCalledWith({ allowInteractive: false });
  });

  it('bypasses interception when roll is a sub-roll (_root is set) (M4)', async () => {
    const shouldInterceptSpy = vi.spyOn(contextManager, 'shouldIntercept');
    const mockWrapped = vi.fn().mockResolvedValue('sub-roll-result');
    const subRoll: any = {
      formula: '1d4',
      terms: [{ faces: 4, number: 1 }],
      _root: { formula: '(1d4)d6' },
    };

    const result = await interceptRollEvaluation(subRoll, mockWrapped, { allowInteractive: false });

    expect(result).toBe('sub-roll-result');
    expect(mockWrapped).toHaveBeenCalledWith({ allowInteractive: false });
    expect(shouldInterceptSpy).not.toHaveBeenCalled();
  });

  it('does not bypass interception when roll._root is self-referential', async () => {
    const shouldInterceptSpy = vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: false,
      context: { isPlayer: false, isSecret: false },
    });
    const mockWrapped = vi.fn().mockResolvedValue('roll-result');
    const selfRootRoll: any = {
      formula: '1d20',
      terms: [{ faces: 20, number: 1 }],
    };
    selfRootRoll._root = selfRootRoll;

    const result = await interceptRollEvaluation(selfRootRoll, mockWrapped);

    expect(result).toBe('roll-result');
    expect(shouldInterceptSpy).toHaveBeenCalled();
  });

  it('bypasses sub-rolls evaluated re-entrantly while a parent roll is being resolved', async () => {
    const shouldInterceptSpy = vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false },
    });

    const d20Term: any = { faces: 20, number: 1 };
    const parentRoll: any = { formula: '1d20', terms: [d20Term] };
    const valuesMap = new Map();
    valuesMap.set(d20Term, [12]);

    const awaitInputSpy = vi
      .spyOn(PPDiceResolver.prototype, 'awaitInput')
      .mockResolvedValue({ isDigital: false, values: valuesMap });

    // Sub-roll that would otherwise be intercepted (no _root); it inherits the parent's
    // non-interactive options
    const subRoll: any = { formula: '1d6', terms: [{ faces: 6, number: 1 }] };
    const subWrapped = vi.fn().mockResolvedValue('sub-result');

    const parentWrapped = vi.fn().mockImplementation(async () => {
      const sub = await interceptRollEvaluation(subRoll, subWrapped, { allowInteractive: false });
      return { total: 12, sub };
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('deadlock: parent roll never resolved')), 1000);
    });

    try {
      const result: any = await Promise.race([
        interceptRollEvaluation(parentRoll, parentWrapped),
        timeout,
      ]);
      expect(result).toEqual({ total: 12, sub: 'sub-result' });
    } finally {
      clearTimeout(timer);
    }

    expect(subWrapped).toHaveBeenCalledWith({ allowInteractive: false });
    expect(shouldInterceptSpy).toHaveBeenCalledOnce();
    expect(awaitInputSpy).toHaveBeenCalledOnce();
    expect(getResolvingDepth()).toBe(0);
  });

  it('still prompts for an unrelated interactive roll while a parent roll is being resolved', async () => {
    const shouldInterceptSpy = vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false },
    });
    const awaitInputSpy = vi
      .spyOn(PPDiceResolver.prototype, 'awaitInput')
      .mockResolvedValue({ isDigital: true });

    let releaseParent: () => void = () => {};
    const parentGate = new Promise<void>((r) => (releaseParent = r));
    let depthInsideParent = -1;
    const parentWrapped = vi.fn().mockImplementation(async () => {
      depthInsideParent = getResolvingDepth();
      await parentGate;
      return 'parent';
    });
    const parentRoll: any = { formula: '1d20', terms: [{ faces: 20, number: 1 }] };
    const pParent = interceptRollEvaluation(parentRoll, parentWrapped);

    // Let the parent reach its native evaluation (resolvingDepth > 0)
    await vi.waitFor(() => expect(parentWrapped).toHaveBeenCalled());
    expect(depthInsideParent).toBe(1);

    const otherRoll: any = { formula: '1d8', terms: [{ faces: 8, number: 1 }] };
    const otherWrapped = vi.fn().mockResolvedValue('other');
    let pOther: Promise<any>;
    try {
      pOther = interceptRollEvaluation(otherRoll, otherWrapped, {});

      // Not bypassed: it went through shouldIntercept and waits for the queue
      expect(shouldInterceptSpy).toHaveBeenCalledTimes(2);
      expect(otherWrapped).not.toHaveBeenCalled();
    } finally {
      releaseParent();
    }
    expect(await pParent).toBe('parent');
    expect(await pOther).toBe('other');
    expect(awaitInputSpy).toHaveBeenCalledTimes(2);
    expect(otherWrapped).toHaveBeenCalledWith({ allowInteractive: false });
    expect(getResolvingDepth()).toBe(0);
  });

  it('resets the resolving depth when wrapped throws after a prompt', async () => {
    const shouldInterceptSpy = vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false },
    });
    vi.spyOn(PPDiceResolver.prototype, 'awaitInput').mockResolvedValue({ isDigital: true });

    const mockRoll: any = { formula: '1d20', terms: [{ faces: 20, number: 1 }] };
    const failingWrapped = vi.fn().mockRejectedValue(new Error('evaluation failure'));

    await expect(interceptRollEvaluation(mockRoll, failingWrapped)).rejects.toThrow(
      'evaluation failure'
    );
    expect(getResolvingDepth()).toBe(0);

    // A later roll is evaluated through the normal interception path again
    const nextRoll: any = { formula: '1d20', terms: [{ faces: 20, number: 1 }] };
    await interceptRollEvaluation(nextRoll, vi.fn().mockResolvedValue('ok'));
    expect(shouldInterceptSpy).toHaveBeenCalledTimes(2);
  });

  it('does not mutate options.skip3d or roll.ghost during physical roll evaluation (M2)', async () => {
    (globalThis as any).game = {
      settings: {
        get: vi.fn((moduleId: string, setting: string) => {
          if (moduleId === MODULE_ID && setting === SETTINGS.ANIMATE_DSN) return false;
          return undefined;
        }),
      },
    };

    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: false, title: 'Strike' },
    });

    const d20Term: any = { faces: 20, number: 1 };
    const mockRoll: any = { formula: '1d20+4', terms: [d20Term], options: {} };
    const valuesMap = new Map();
    valuesMap.set(d20Term, [19]);

    vi.spyOn(PPDiceResolver.prototype, 'awaitInput').mockResolvedValue({
      isDigital: false,
      values: valuesMap,
    });

    const options: Record<string, any> = { customOpt: true };
    const mockWrapped = vi.fn().mockImplementation(async () => {
      return { total: 23, evaluated: true };
    });

    await interceptRollEvaluation(mockRoll, mockWrapped, options);

    expect(options.skip3d).toBeUndefined();
    expect((mockRoll as any).ghost).toBeUndefined();
  });
});

describe('Initiative Interception & Check Context', () => {
  afterEach(() => {
    delete (globalThis as any).Combatant;
    delete (globalThis as any).CONFIG;
    delete (globalThis as any).game;
    delete (globalThis as any).Roll;
    delete (globalThis as any).libWrapper;
    clearPf2eActiveCheckContext();
  });

  it('tags rolls with actor and combatant in Combatant.prototype.getInitiativeRoll', () => {
    const mockActor = { id: 'actor-pc', name: 'Valeros', type: 'character', hasPlayerOwner: true };

    class MockCombatant {
      actor = mockActor;
      _getInitiativeFormula() {
        return '1d20+2';
      }
      getInitiativeRoll(formula?: string) {
        return (globalThis as any).Roll.create(formula || this._getInitiativeFormula());
      }
    }

    (globalThis as any).Roll = {
      create: (formula: string) => ({
        formula,
        options: {},
      }),
    };
    (globalThis as any).Combatant = MockCombatant;
    (globalThis as any).CONFIG = { Combatant: { documentClass: MockCombatant } };

    registerInitiativeInterception();

    const combatant = new MockCombatant();
    const roll = combatant.getInitiativeRoll();

    expect((roll as any)._actor).toBe(mockActor);
    expect((roll as any)._combatant).toBe(combatant);
    expect(roll.options?.type).toBe('initiative');
    expect(roll.options?.initiative).toBe(true);
  });

  it('tags rolls with actor and combatant using libWrapper when available', () => {
    const mockActor = { id: 'actor-pc', name: 'Valeros', type: 'character', hasPlayerOwner: true };

    class MockCombatant {
      actor = mockActor;
      _getInitiativeFormula() {
        return '1d20+2';
      }
      getInitiativeRoll(formula?: string) {
        return { formula: formula || '1d20+2', options: {} };
      }
    }

    (globalThis as any).Combatant = MockCombatant;
    (globalThis as any).CONFIG = { Combatant: { documentClass: MockCombatant } };

    const registeredWrappers: Record<string, (...args: any[]) => any> = {};
    (globalThis as any).libWrapper = {
      register: vi.fn((_mod, target, fn, _type) => {
        registeredWrappers[target] = fn;
      }),
    };

    registerInitiativeInterception();

    expect((globalThis as any).libWrapper.register).toHaveBeenCalledWith(
      MODULE_ID,
      'Combatant.prototype.getInitiativeRoll',
      expect.any(Function),
      'WRAPPER'
    );

    const combatant = new MockCombatant();
    const wrappedFn = registeredWrappers['Combatant.prototype.getInitiativeRoll'];
    expect(wrappedFn).toBeDefined();
    const fakeWrapped = (formula?: string) => ({ formula: formula || '1d20+2', options: {} });
    const roll = wrappedFn!.call(combatant, fakeWrapped, '1d20+2');

    expect(roll._actor).toBe(mockActor);
    expect(roll._combatant).toBe(combatant);
    expect(roll.options?.type).toBe('initiative');
    expect(roll.options?.initiative).toBe(true);
  });

  it('preserves context in PF2e/SF2e Check.roll wrapper', async () => {
    const mockActor = { id: 'actor-pc', uuid: 'Actor.pc1', name: 'Ezren', type: 'character' };
    const mockContext: any = { actor: mockActor, type: 'initiative', skipDialog: true };
    let capturedContext: any = null;

    (globalThis as any).game = {
      pf2e: {
        Check: {
          roll: async (_check: any, _context: any) => {
            capturedContext = getPf2eActiveCheckContext();
            return { evaluated: true, total: 15 };
          },
        },
      },
    };

    registerInitiativeInterception();

    await (globalThis as any).game.pf2e.Check.roll({}, mockContext);

    expect(capturedContext).toBe(mockContext);
    expect(mockContext.identifier).toBe('Actor.pc1');
    expect(getPf2eActiveCheckContext()).toBeNull();
  });

  it('preserves context in PF2e/SF2e Check.roll wrapper with libWrapper', async () => {
    const mockActor = { id: 'actor-pc', uuid: 'Actor.pc1', name: 'Ezren', type: 'character' };
    const mockContext: any = { actor: mockActor, type: 'initiative', skipDialog: true };
    let capturedContext: any = null;

    (globalThis as any).game = {
      pf2e: {
        Check: {
          roll: async (_check: any, _context: any) => ({ evaluated: true, total: 15 }),
        },
      },
    };

    const registeredWrappers: Record<string, (...args: any[]) => any> = {};
    (globalThis as any).libWrapper = {
      register: vi.fn((_mod, target, fn, _type) => {
        registeredWrappers[target] = fn;
      }),
    };

    registerInitiativeInterception();

    expect((globalThis as any).libWrapper.register).toHaveBeenCalledWith(
      MODULE_ID,
      'game.pf2e.Check.roll',
      expect.any(Function),
      'WRAPPER'
    );

    const wrappedFn = registeredWrappers['game.pf2e.Check.roll'];
    expect(wrappedFn).toBeDefined();
    const fakeWrapped = vi.fn().mockImplementation(async (_check: any, _context: any) => {
      capturedContext = getPf2eActiveCheckContext();
      return { evaluated: true, total: 15 };
    });

    await wrappedFn!(fakeWrapped, {}, mockContext);

    expect(capturedContext).toBe(mockContext);
    expect(mockContext.identifier).toBe('Actor.pc1');
    expect(getPf2eActiveCheckContext()).toBeNull();
  });

  it('supports SF2e Check.roll when game.sf2e is present instead of game.pf2e', async () => {
    const mockActor = { id: 'actor-sf', uuid: 'Actor.sf1', name: 'Raia', type: 'character' };
    const mockContext: any = { actor: mockActor, type: 'initiative', skipDialog: true };
    let capturedContext: any = null;

    (globalThis as any).game = {
      sf2e: {
        Check: {
          roll: async (_check: any, _context: any) => {
            capturedContext = getPf2eActiveCheckContext();
            return { evaluated: true, total: 18 };
          },
        },
      },
    };

    registerInitiativeInterception();

    await (globalThis as any).game.sf2e.Check.roll({}, mockContext);

    expect(capturedContext).toBe(mockContext);
    expect(mockContext.identifier).toBe('Actor.sf1');
    expect(getPf2eActiveCheckContext()).toBeNull();
  });

  it('clears active check context even if wrapped Check.roll throws', async () => {
    const mockActor = { id: 'actor-pc', uuid: 'Actor.pc1', name: 'Ezren' };
    const mockContext: any = { actor: mockActor };

    (globalThis as any).game = {
      pf2e: {
        Check: {
          roll: async () => {
            expect(getPf2eActiveCheckContext()).toBe(mockContext);
            throw new Error('Check.roll failed');
          },
        },
      },
    };

    registerInitiativeInterception();

    await expect((globalThis as any).game.pf2e.Check.roll({}, mockContext)).rejects.toThrow(
      'Check.roll failed'
    );

    expect(getPf2eActiveCheckContext()).toBeNull();
  });

  it('provides getPf2eActiveCheckContext, setPf2eActiveCheckContext, and clearPf2eActiveCheckContext helpers', () => {
    expect(getPf2eActiveCheckContext()).toBeNull();
    const testCtx = { test: 123 };
    setPf2eActiveCheckContext(testCtx);
    expect(getPf2eActiveCheckContext()).toBe(testCtx);
    clearPf2eActiveCheckContext();
    expect(getPf2eActiveCheckContext()).toBeNull();
  });

  it('keeps overlapping Check.roll contexts independent', async () => {
    const ctxA: any = { actor: { id: 'a', uuid: 'Actor.a' } };
    const ctxB: any = { actor: { id: 'b', uuid: 'Actor.b' } };
    let releaseB: () => void = () => {};
    const gateB = new Promise<void>((r) => (releaseB = r));
    let seenAfterAFinished: any = null;

    (globalThis as any).game = {
      pf2e: {
        Check: {
          roll: async (_check: any, ctx: any) => {
            if (ctx === ctxB) {
              await gateB;
              seenAfterAFinished = getPf2eActiveCheckContext();
            }
            return {};
          },
        },
      },
    };
    registerInitiativeInterception();

    const pB = (globalThis as any).game.pf2e.Check.roll({}, ctxB);
    await (globalThis as any).game.pf2e.Check.roll({}, ctxA);
    releaseB();
    await pB;

    expect(seenAfterAFinished).toBe(ctxB);
    expect(getPf2eActiveCheckContext()).toBeNull();
  });

  it('looks up the in-flight check context by actor when several are active', () => {
    const ctxA: any = { actor: { id: 'a', uuid: 'Actor.a' } };
    const ctxB: any = { actor: { id: 'b', uuid: 'Actor.b' } };
    setPf2eActiveCheckContext(ctxA);
    setPf2eActiveCheckContext(ctxB);

    expect(getPf2eActiveCheckContext()).toBeNull();
    expect(getPf2eActiveCheckContext({ uuid: 'Actor.a' })).toBe(ctxA);
    expect(getPf2eActiveCheckContext({ id: 'b' })).toBe(ctxB);
    expect(getPf2eActiveCheckContext({ id: 'zzz' })).toBeNull();

    clearPf2eActiveCheckContext(ctxA);
    expect(getPf2eActiveCheckContext()).toBe(ctxB);
    clearPf2eActiveCheckContext();
    expect(getPf2eActiveCheckContext()).toBeNull();
  });

  it('matches the in-flight check context by roll identifier (and type) before actor', () => {
    const actor = { id: 'a', uuid: 'Actor.a' };
    const ctxSkill: any = { actor, identifier: 'Actor.a', type: 'skill-check' };
    const ctxSave: any = { actor, identifier: 'Actor.a', type: 'saving-throw' };
    const ctxOther: any = { actor: { id: 'b', uuid: 'Actor.b' }, identifier: 'Actor.b' };
    setPf2eActiveCheckContext(ctxSkill);
    setPf2eActiveCheckContext(ctxSave);
    setPf2eActiveCheckContext(ctxOther);

    const roll = (options: Record<string, any>) => ({ options });
    expect(getPf2eActiveCheckContext(undefined, roll({ identifier: 'Actor.b' }))).toBe(ctxOther);
    expect(
      getPf2eActiveCheckContext(undefined, roll({ identifier: 'Actor.a', type: 'saving-throw' }))
    ).toBe(ctxSave);
    // Type not defined on the roll: first identifier match
    expect(getPf2eActiveCheckContext(undefined, roll({ identifier: 'Actor.a' }))).toBe(ctxSkill);
    // No identifier match: actor fallback, else null
    expect(getPf2eActiveCheckContext({ id: 'b' }, roll({ identifier: 'Item.x' }))).toBe(ctxOther);
    expect(getPf2eActiveCheckContext(undefined, roll({ identifier: 'Item.x' }))).toBeNull();
  });

  it('allows multiple calls to registerInitiativeInterception without error', () => {
    expect(() => {
      registerInitiativeInterception();
      registerInitiativeInterception();
    }).not.toThrow();
  });

  it('is idempotent on repeated registrations without libWrapper', () => {
    class MockCombatant {
      actor = { id: 'actor-1' };
      _getInitiativeFormula() {
        return '1d20';
      }
      getInitiativeRoll(formula?: string) {
        return { formula: formula || '1d20', options: {} };
      }
    }

    (globalThis as any).Combatant = MockCombatant;
    (globalThis as any).CONFIG = { Combatant: { documentClass: MockCombatant } };

    registerInitiativeInterception();
    const wrappedOnce = MockCombatant.prototype.getInitiativeRoll;
    registerInitiativeInterception();
    const wrappedTwice = MockCombatant.prototype.getInitiativeRoll;

    expect(wrappedOnce).toBe(wrappedTwice);
  });

  it('handles CombatantClass without getInitiativeRoll gracefully', () => {
    class EmptyCombatant {}
    (globalThis as any).Combatant = EmptyCombatant;
    (globalThis as any).CONFIG = { Combatant: { documentClass: EmptyCombatant } };

    expect(() => registerInitiativeInterception()).not.toThrow();
  });

  it('allows multiple calls to registerInitiativeInterception without error when libWrapper throws on duplicate registration', () => {
    const registered = new Set<string>();
    (globalThis as any).libWrapper = {
      register: vi.fn((_mod, target) => {
        if (registered.has(target)) throw new Error(`Already registered ${target}`);
        registered.add(target);
      }),
    };
    class MockCombatant {
      getInitiativeRoll() {}
    }
    (globalThis as any).Combatant = MockCombatant;
    (globalThis as any).game = { pf2e: { Check: { roll: vi.fn() } } };

    expect(() => {
      registerInitiativeInterception();
      registerInitiativeInterception();
    }).not.toThrow();
  });

  it('forwards multiple arguments in Combatant.prototype.getInitiativeRoll', () => {
    let capturedArgs: any[] = [];
    class MockCombatant {
      actor = { id: 'actor-1' };
      getInitiativeRoll(...args: any[]) {
        capturedArgs = args;
        return { formula: args[0], options: {} };
      }
    }

    (globalThis as any).Combatant = MockCombatant;
    (globalThis as any).CONFIG = { Combatant: { documentClass: MockCombatant } };

    registerInitiativeInterception();

    const combatant = new MockCombatant();
    combatant.getInitiativeRoll('2d20kh', { extra: true }, 42);

    expect(capturedArgs).toEqual(['2d20kh', { extra: true }, 42]);
  });

  it('targets game.sf2e.Check.roll in libWrapper when game.pf2e has no Check.roll', () => {
    (globalThis as any).game = {
      pf2e: {},
      sf2e: {
        Check: {
          roll: vi.fn(),
        },
      },
    };

    (globalThis as any).libWrapper = {
      register: vi.fn(),
    };

    registerInitiativeInterception();

    expect((globalThis as any).libWrapper.register).toHaveBeenCalledWith(
      MODULE_ID,
      'game.sf2e.Check.roll',
      expect.any(Function),
      'WRAPPER'
    );
  });
});

describe('No-prompt zones (enrichHTML / Roll.simulate)', () => {
  let enrichImpl: (...args: any[]) => Promise<any>;
  let simulateImpl: (...args: any[]) => Promise<any>;

  const installTargets = () => {
    const TextEditor: any = {
      enrichHTML: async function (this: any, ...args: any[]) {
        return enrichImpl.apply(this, args);
      },
    };
    const RollClass: any = {
      simulate: async function (this: any, ...args: any[]) {
        return simulateImpl.apply(this, args);
      },
    };
    (globalThis as any).foundry = { applications: { ux: { TextEditor } } };
    (globalThis as any).Roll = RollClass;
    return { TextEditor, RollClass };
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete (globalThis as any).foundry;
    delete (globalThis as any).Roll;
    delete (globalThis as any).libWrapper;
  });

  const interceptAll = () =>
    vi.spyOn(contextManager, 'shouldIntercept').mockReturnValue({
      intercept: true,
      context: { isPlayer: true, isSecret: true },
    });

  it('does not prompt for non-interactive rolls inside enrichHTML / simulate, but does for interactive ones', async () => {
    const shouldInterceptSpy = interceptAll();
    const awaitInputSpy = vi
      .spyOn(PPDiceResolver.prototype, 'awaitInput')
      .mockResolvedValue({ isDigital: true });
    const { TextEditor, RollClass } = installTargets();

    const evaluateInside = async (opts: Record<string, any>) => {
      expect(getNoPromptDepth()).toBe(1);
      const roll: any = { formula: '1d20', terms: [{ faces: 20, number: 1 }] };
      const wrapped = vi.fn().mockResolvedValue('rolled');
      await interceptRollEvaluation(roll, wrapped, opts);
      return wrapped;
    };

    enrichImpl = async (html: string) => {
      const wrapped = await evaluateInside({ allowInteractive: false });
      expect(wrapped).toHaveBeenCalledWith({ allowInteractive: false });
      return `<p>${html}</p>`;
    };
    simulateImpl = async () => {
      await evaluateInside({ allowInteractive: false });
      return [1, 2];
    };

    registerNoPromptZones();

    expect(await TextEditor.enrichHTML('[[1d20]]')).toBe('<p>[[1d20]]</p>');
    expect(await RollClass.simulate('1d20', 2)).toEqual([1, 2]);
    expect(shouldInterceptSpy).not.toHaveBeenCalled();
    expect(awaitInputSpy).not.toHaveBeenCalled();
    expect(getNoPromptDepth()).toBe(0);

    // An interactive roll inside the zone is still intercepted
    enrichImpl = async () => {
      await evaluateInside({});
      return 'done';
    };
    await TextEditor.enrichHTML('x');
    expect(shouldInterceptSpy).toHaveBeenCalledOnce();
    expect(awaitInputSpy).toHaveBeenCalledOnce();
    expect(getNoPromptDepth()).toBe(0);
  });

  it('decrements the no-prompt depth when the wrapped call throws', async () => {
    const { TextEditor } = installTargets();
    enrichImpl = async () => {
      throw new Error('enrich failure');
    };
    registerNoPromptZones();
    await expect(TextEditor.enrichHTML('x')).rejects.toThrow('enrich failure');
    expect(getNoPromptDepth()).toBe(0);
  });

  it('is idempotent without libWrapper and skips missing targets', () => {
    const { TextEditor, RollClass } = installTargets();
    registerNoPromptZones();
    const enrich = TextEditor.enrichHTML;
    const simulate = RollClass.simulate;
    registerNoPromptZones();
    expect(TextEditor.enrichHTML).toBe(enrich);
    expect(RollClass.simulate).toBe(simulate);

    delete (globalThis as any).foundry;
    delete (globalThis as any).Roll;
    expect(() => registerNoPromptZones()).not.toThrow();
  });

  it('registers WRAPPER wrappers with libWrapper', async () => {
    installTargets();
    const registered: Record<string, (...args: any[]) => any> = {};
    (globalThis as any).libWrapper = {
      register: vi.fn((_mod, target, fn, _type) => {
        registered[target] = fn;
      }),
    };
    registerNoPromptZones();

    expect((globalThis as any).libWrapper.register).toHaveBeenCalledWith(
      MODULE_ID,
      'foundry.applications.ux.TextEditor.enrichHTML',
      expect.any(Function),
      'WRAPPER'
    );
    expect((globalThis as any).libWrapper.register).toHaveBeenCalledWith(
      MODULE_ID,
      'Roll.simulate',
      expect.any(Function),
      'WRAPPER'
    );

    let depthSeen = -1;
    const wrapped = vi.fn().mockImplementation(async () => {
      depthSeen = getNoPromptDepth();
      return 'ok';
    });
    expect(await registered['Roll.simulate']!(wrapped, '1d20', 3)).toBe('ok');
    expect(wrapped).toHaveBeenCalledWith('1d20', 3);
    expect(depthSeen).toBe(1);
    expect(getNoPromptDepth()).toBe(0);
  });

  it('skips silently when libWrapper refuses a target', () => {
    (globalThis as any).libWrapper = {
      register: vi.fn(() => {
        throw new Error('target not found');
      }),
    };
    expect(() => registerNoPromptZones()).not.toThrow();
  });
});
