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
  /** Roll whose die is never shown (pf2e-hud Recall Knowledge modifier-only checks); never prompted. */
  isSilent?: boolean;
}

export interface RollContextProvider {
  name: string;
  supports(): boolean;
  resolveContext(roll: any, options?: Record<string, any>): RollEvaluationContext | null;
}
