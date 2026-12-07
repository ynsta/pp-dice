export const MODULE_ID = 'pp-dice';

export const SETTINGS = {
  ENABLED: 'enabled',
  INTERCEPT_GM_ROLLS: 'interceptGmRolls',
  INTERCEPT_SECRET_ROLLS: 'interceptSecretRolls',
  SHOW_CHAT_BADGE: 'showChatBadge',
  ANIMATE_DSN: 'animateDSN',
} as const;

export const FLAGS = {
  PHYSICAL_ROLL: 'isPhysicalRoll',
  ORIGINAL_RESULTS: 'originalResults',
} as const;
