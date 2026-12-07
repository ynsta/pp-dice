export interface RollEvaluationContext {
  actor?: any;
  token?: any;
  isPlayer: boolean;
  isSecret: boolean;
  title?: string;
  action?: string;
  rollMode?: string;
  sourceSystem?: string;
  isFortune?: boolean;
  isMisfortune?: boolean;
  /** Roll whose result is never shown (e.g. PF2e check with createMessage: false); never prompted. */
  isSilent?: boolean;
}

export interface RollContextProvider {
  name: string;
  supports(): boolean;
  resolveContext(roll: any, options?: Record<string, any>): RollEvaluationContext | null;
}
