import { palette } from "./workspace";
export const COLORS = {
  background: palette.canvas,
  backgroundDeep: palette.navy,
  surface: palette.paper,
  surfaceLight: palette.tint,
  surfaceMuted: palette.subtle,

  primary: palette.blue,
  primaryDark: palette.link,
  primaryLight: palette.link,

  text: palette.ink,
  textMuted: palette.muted,
  textSoft: palette.faint,

  success: palette.success,
  warning: palette.warning,
  danger: palette.danger,

  border: palette.line,
  borderStrong: palette.field,
  glass: palette.paper,
  overlay: "rgba(2, 11, 22, 0.78)",

  white: "#FFFFFF",
  black: "#000000",
  transparent: "transparent",
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

export const RADIUS = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const FONT_SIZE = {
  caption: 11,
  small: 13,
  body: 16,
  bodyLarge: 18,
  title: 24,
  heading: 26,
  hero: 36,
} as const;

export const SHADOWS = {
  card: {
    shadowColor: COLORS.black,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: {
      width: 0,
      height: 3,
    },
    elevation: 2,
  },

  primaryButton: {
    shadowColor: COLORS.primary,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: {
      width: 0,
      height: 3,
    },
    elevation: 2,
  },
} as const;
// Shared visual density for phone screens. Touch controls remain at least 44pt.
export const UI = {
  screenPadding: 16,
  cardPadding: 16,
  cardRadius: 12,
  pageTitle: 22,
  metricValue: 20,
  controlHeight: 48,
  navigationSize: 44,
} as const;
