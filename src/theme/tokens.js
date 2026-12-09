// Brandvaro design tokens — dark theme.
// Colour distribution: ~60% midnight black (canvas, surfaces), ~30% gold (body text tone,
// figures, charts, active states, hero panels), ~10% cloud white (titles, names, key numbers).
export const C = {
  ink0: '#07080c', ink1: '#0b0d13', ink2: '#10131b', ink3: '#171b25', ink4: '#212634',

  gold50: '#fbf3dc', gold100: '#f3e2b0', gold200: '#e9cd86', gold300: '#ddb866', gold400: '#d1a64a',
  gold500: '#b98d33', gold600: '#8f6c26', gold700: '#5e471b', gold800: '#33280f', gold900: '#1a1509',
  goldInk: '#1d1606',
  goldA04: 'rgba(209,166,74,0.04)', goldA08: 'rgba(209,166,74,0.08)', goldA12: 'rgba(209,166,74,0.12)',
  goldA18: 'rgba(209,166,74,0.18)', goldA28: 'rgba(209,166,74,0.28)',

  white: '#f6f4ee',
  text1: '#f6f4ee', text2: '#dcd2b6', text3: '#a0967c', text4: '#6f6957',
  line1: 'rgba(209,166,74,0.10)', line2: 'rgba(209,166,74,0.18)', line3: 'rgba(209,166,74,0.32)',

  ok: '#4cc38a', okA: 'rgba(76,195,138,0.14)',
  bad: '#f2695c', badA: 'rgba(242,105,92,0.14)',
  warn: '#f59e4b', warnA: 'rgba(245,158,75,0.14)',
  info: '#7fa7f5', infoA: 'rgba(127,167,245,0.14)',
  violet: '#b9a0f2', violetA: 'rgba(185,160,242,0.14)',
  scrim: 'rgba(3,4,7,0.72)',
};

export const F = {
  display: 'Manrope_700Bold',
  displayX: 'Manrope_800ExtraBold',
  displayS: 'Manrope_600SemiBold',
  ui: 'Inter_400Regular',
  uiM: 'Inter_500Medium',
  uiS: 'Inter_600SemiBold',
  uiB: 'Inter_700Bold',
};

export const S = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 7: 32, 8: 40, 9: 56 };
// Radii follow hierarchy: tags < controls < panels < hero/sheets.
export const R = { xs: 6, sm: 10, md: 14, lg: 22, pill: 999 };

export const TYPE = {
  hero: { fontFamily: F.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.6, color: C.goldInk },
  display: { fontFamily: F.displayX, fontSize: 36, lineHeight: 38, letterSpacing: -1, color: C.text1 },
  h1: { fontFamily: F.display, fontSize: 26, lineHeight: 31, letterSpacing: -0.5, color: C.text1 },
  h2: { fontFamily: F.display, fontSize: 19, lineHeight: 24, letterSpacing: -0.2, color: C.text1 },
  h3: { fontFamily: F.display, fontSize: 15.5, lineHeight: 21, color: C.text1 },
  body: { fontFamily: F.ui, fontSize: 14.5, lineHeight: 21, color: C.text2 },
  bodyM: { fontFamily: F.uiM, fontSize: 14.5, lineHeight: 21, color: C.text2 },
  strong: { fontFamily: F.uiS, fontSize: 14.5, lineHeight: 21, color: C.text1 },
  sm: { fontFamily: F.ui, fontSize: 13, lineHeight: 18, color: C.text3 },
  smS: { fontFamily: F.uiS, fontSize: 13, lineHeight: 18, color: C.text2 },
  xs: { fontFamily: F.uiM, fontSize: 11.5, lineHeight: 15, color: C.text3 },
  num: { fontFamily: F.display, fontSize: 28, lineHeight: 32, letterSpacing: -0.5, color: C.text1, fontVariant: ['tabular-nums'] },
  label: { fontFamily: F.uiS, fontSize: 13, lineHeight: 18, color: C.text2 },
};

export const MIN_TOUCH = 44;
