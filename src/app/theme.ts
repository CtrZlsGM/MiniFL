/**
 * @file src/app/theme.ts
 * @role FL Studio-inspired dark hardware theme tokens and palette helpers.
 * @publicAPI THEME, CHANNEL_COLORS, PATTERN_COLORS
 */

export const THEME = {
  bg: '#1b1b1f',
  panel: '#202026',
  surface: '#25252d',
  raised: '#2d2d36',
  border: '#2a2a32',
  borderStrong: '#3b3b47',
  text: '#e6e6ec',
  textMuted: '#8b8d9c',
  accent: '#e0913a',
  accentHover: '#ec9f4b',
  accentDim: 'rgba(224, 145, 58, 0.16)',
  play: '#9ece6a',
  playDim: 'rgba(158, 206, 106, 0.18)',
  danger: '#f7768e',
  info: '#7aa2f7',
  purple: '#bb9af7',
  cyan: '#7dcfff',
  yellow: '#e0af68',
} as const;

export const CHANNEL_COLORS = [
  '#e0913a',
  '#f7768e',
  '#7dcfff',
  '#7aa2f7',
  '#e0af68',
  '#9ece6a',
  '#bb9af7',
  '#2ac3de',
] as const;

export const PATTERN_COLORS = [
  '#e0913a',
  '#9ece6a',
  '#7aa2f7',
  '#bb9af7',
  '#7dcfff',
  '#e0af68',
  '#f7768e',
  '#2ac3de',
] as const;
