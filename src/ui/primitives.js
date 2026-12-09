import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, TextInput, View, useWindowDimensions } from 'react-native';
import { C, F, R, S, MIN_TOUCH } from '../theme/tokens';
import { T } from './Text';
import { Icon } from './Icon';
import { haptic } from '../lib/prefs';
import { STATUS, TEMPERATURE, AVAILABILITY } from '../config/vocabulary';
import { initials, num } from '../lib/format';

export const useWide = () => useWindowDimensions().width >= 768;

// Pressable with platform feedback: ripple on Android, dimming on iOS.
export function Press({ onPress, style, children, haptics = true, disabled, ...rest }) {
  return (
    <Pressable
      onPress={onPress ? (e) => { if (haptics) haptic.tap(); onPress(e); } : undefined}
      disabled={disabled}
      android_ripple={onPress ? { color: C.goldA18 } : undefined}
      style={({ pressed }) => [style, pressed && Platform.OS === 'ios' && { opacity: 0.68 }]}
      {...rest}
    >
      {children}
    </Pressable>
  );
}

const BTN = {
  primary: { bg: C.gold400, fg: C.goldInk, border: C.gold400 },
  secondary: { bg: C.ink3, fg: C.text1, border: C.line2 },
  quiet: { bg: C.goldA08, fg: C.gold200, border: 'transparent' },
  ghost: { bg: 'transparent', fg: C.gold300, border: 'transparent' },
  danger: { bg: C.badA, fg: C.bad, border: 'rgba(242,105,92,0.32)' },
};

/** onPress may return a promise: the button shows progress until it settles. */
export function Button({ label, onPress, variant = 'primary', icon, size = 'md', loading, disabled, style, accessibilityLabel, accessibilityHint }) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const spinning = !!(loading || busy);
  const V = BTN[variant] || BTN.primary;
  const handle = () => {
    if (spinning || !onPress) return;
    const r = onPress();
    if (r && typeof r.then === 'function') {
      setBusy(true);
      const done = () => { if (alive.current) setBusy(false); };
      r.then(done, (e) => { done(); console.warn('[button]', e); });
    }
  };
  return (
    <Press
      onPress={handle}
      disabled={disabled || spinning}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, busy: spinning }}
      style={[st.btn, size === 'sm' && st.btnSm, { backgroundColor: V.bg, borderColor: V.border }, disabled && { opacity: 0.45 }, style]}
    >
      {spinning ? <ActivityIndicator size="small" color={V.fg} /> : icon ? <Icon name={icon} size={size === 'sm' ? 16 : 18} color={V.fg} /> : null}
      {label ? <T v="smS" color={V.fg} numberOfLines={1} style={size !== 'sm' && { fontSize: 15 }}>{label}</T> : null}
    </Press>
  );
}

export function IconButton({ icon, onPress, label, badge, color = C.text2, size = 22, style, disabled }) {
  return (
    <Press
      onPress={onPress} disabled={disabled} hitSlop={6}
      accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge}` : label}
      style={[st.iconBtn, disabled && { opacity: 0.4 }, style]}
    >
      <Icon name={icon} size={size} color={color} />
      {badge ? (
        <View style={st.badge}><T v="xs" color={C.goldInk} style={st.badgeText}>{badge > 99 ? '99+' : badge}</T></View>
      ) : null}
    </Press>
  );
}

export function Badge({ count, tone = 'gold' }) {
  if (!count) return null;
  return (
    <View style={[st.badgeInline, tone === 'bad' && { backgroundColor: C.bad }]}>
      <T v="xs" color={tone === 'bad' ? C.white : C.goldInk} style={st.badgeText}>{count > 999 ? '999+' : num(count)}</T>
    </View>
  );
}

export function Chip({ label, active, onPress, icon, count, onClear, style }) {
  const fg = active ? C.goldInk : C.text2;
  return (
    <Press
      onPress={onClear || onPress} hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole="button" accessibilityState={{ selected: !!active }}
      accessibilityLabel={onClear ? `${label}. Remove filter` : count != null ? `${label}, ${count}` : label}
      style={[st.chip, active && st.chipOn, style]}
    >
      {icon ? <Icon name={icon} size={15} color={active ? C.goldInk : C.text3} /> : null}
      <T v="smS" color={fg} numberOfLines={1}>{label}</T>
      {count != null ? <T v="xs" color={active ? C.goldInk : C.text3} style={st.tab}>{num(count)}</T> : null}
      {onClear ? <Icon name="x" size={14} color={fg} /> : null}
    </Press>
  );
}

export function Segmented({ options, value, onChange, style }) {
  return (
    <View style={[st.seg, style]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Press
            key={String(o.value)} onPress={() => onChange(o.value)}
            accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={o.count != null ? `${o.label}, ${o.count}` : o.label}
            style={[st.segItem, on && st.segOn]}
          >
            <T v="smS" color={on ? C.goldInk : C.text2} numberOfLines={1}>{o.label}</T>
            {o.count != null ? <T v="xs" color={on ? C.goldInk : o.alert && o.count ? C.bad : C.text3} style={st.tab}>{num(o.count)}</T> : null}
          </Press>
        );
      })}
    </View>
  );
}

export const Field = forwardRef(function Field({ label, error, hint, style, inputStyle, multiline, right, onFocus, onBlur, ...props }, ref) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ gap: 6 }, style]}>
      {label ? <T v="label">{label}</T> : null}
      <View style={[st.input, focus && st.inputFocus, error && st.inputErr, multiline && st.inputMulti]}>
        <TextInput
          ref={ref}
          placeholderTextColor={C.text4} selectionColor={C.gold400} cursorColor={C.gold400}
          multiline={multiline} maxFontSizeMultiplier={1.5}
          accessibilityLabel={label} accessibilityHint={error || hint}
          {...props}
          onFocus={(e) => { setFocus(true); onFocus?.(e); }}
          onBlur={(e) => { setFocus(false); onBlur?.(e); }}
          style={[st.inputText, multiline && st.inputTextMulti, inputStyle]}
        />
        {right}
      </View>
      {error ? (
        <View style={st.errRow}><Icon name="alertCircle" size={14} color={C.bad} /><T v="sm" color={C.bad} style={{ flex: 1 }}>{error}</T></View>
      ) : hint ? <T v="sm">{hint}</T> : null}
    </View>
  );
});

/** A field that opens a choice sheet. `onOpen` shows the menu (see Sheet.openMenu). */
export function SelectField({ label, valueLabel, placeholder = 'Choose', error, onOpen, style, icon }) {
  return (
    <View style={[{ gap: 6 }, style]}>
      {label ? <T v="label">{label}</T> : null}
      <Press onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${label}: ${valueLabel || placeholder}`} accessibilityHint={error} style={[st.input, error && st.inputErr]}>
        {icon ? <Icon name={icon} size={18} color={C.text3} /> : null}
        <T v="body" color={valueLabel ? C.text1 : C.text4} style={{ flex: 1 }} numberOfLines={1}>{valueLabel || placeholder}</T>
        <Icon name="chevDown" size={18} color={C.text3} />
      </Press>
      {error ? <View style={st.errRow}><Icon name="alertCircle" size={14} color={C.bad} /><T v="sm" color={C.bad} style={{ flex: 1 }}>{error}</T></View> : null}
    </View>
  );
}

export function SwitchRow({ label, hint, value, onValueChange, disabled }) {
  return (
    <View style={st.switchRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong">{label}</T>
        {hint ? <T v="sm">{hint}</T> : null}
      </View>
      <Switch
        value={!!value} disabled={disabled} accessibilityLabel={label} accessibilityHint={hint}
        onValueChange={(v) => { haptic.tap(); onValueChange(v); }}
        trackColor={{ false: C.ink4, true: C.gold500 }} thumbColor={value ? C.gold100 : C.text3} ios_backgroundColor={C.ink4}
      />
    </View>
  );
}

export function Panel({ title, sub, action, children, style, flush }) {
  return (
    <View style={[st.panel, style]}>
      {title ? (
        <View style={st.panelHead}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3" accessibilityRole="header">{title}</T>
            {sub ? <T v="sm">{sub}</T> : null}
          </View>
          {action ? (
            <Press onPress={action.onPress} hitSlop={10} accessibilityRole="link" style={st.panelAction}>
              <T v="smS" color={C.gold300}>{action.label}</T>
              <Icon name="chevRight" size={14} color={C.gold300} />
            </Press>
          ) : null}
        </View>
      ) : null}
      <View style={flush ? null : { paddingHorizontal: S[4], paddingBottom: S[4], paddingTop: title ? 0 : S[4] }}>{children}</View>
    </View>
  );
}

export function StatusPill({ status }) {
  const s = STATUS[status];
  if (!s) return null;
  return (
    <View style={st.pill} accessibilityLabel={`Status: ${s.label}`}>
      <View style={[st.dot, { backgroundColor: s.color }]} />
      <T v="xs" color={C.text2} numberOfLines={1}>{s.label}</T>
    </View>
  );
}

export function TempTag({ temp, score }) {
  const t = TEMPERATURE[temp];
  if (!t) return null;
  return (
    <View style={st.temp} accessibilityLabel={`${t.label} lead${score != null ? `, score ${score}` : ''}`}>
      <Icon name="flame" size={13} color={t.color} />
      <T v="xs" color={t.color}>{t.label}{score != null ? ` ${score}` : ''}</T>
    </View>
  );
}

const AV_TONES = [[C.gold800, C.gold200], [C.ink4, C.text1], [C.gold700, C.gold100], ['#2a2416', C.gold300]];
export function Avatar({ name = '', size = 36, ring }) {
  const i = [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_TONES.length;
  const [bg, fg] = AV_TONES[i];
  return (
    <View
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2 : 0, borderColor: ring || 'transparent' }}
    >
      <T v="xs" color={fg} style={{ fontFamily: F.uiB, fontSize: Math.round(size * 0.36) }} maxFontSizeMultiplier={1}>{initials(name)}</T>
    </View>
  );
}

export function ClientBadge({ code, name }) {
  if (!code) return null;
  return (
    <View style={st.client} accessibilityLabel={name ? `Client: ${name}` : `Client ${code}`}>
      <T v="xs" color={C.gold200} style={{ fontFamily: F.uiB, letterSpacing: 0.3 }}>{code}</T>
    </View>
  );
}

const AVAIL_COLOR = { available: C.ok, break: C.warn, offline: C.text4 };
export function AvailTag({ value, onPress }) {
  const a = AVAILABILITY[value] || AVAILABILITY.offline;
  const body = (
    <>
      <View style={[st.dot, { backgroundColor: AVAIL_COLOR[value] || C.text4 }]} />
      <T v="xs" color={C.text2}>{a.label}</T>
      {onPress ? <Icon name="chevDown" size={12} color={C.text3} /> : null}
    </>
  );
  if (!onPress) return <View style={st.pill} accessibilityLabel={`Availability: ${a.label}`}>{body}</View>;
  return <Press onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Availability: ${a.label}. Change`} style={st.pill}>{body}</Press>;
}

/** A metric tile. With onPress it is a link to exactly the records the number counts. */
export function Kpi({ label, value, foot, onPress, tone, style }) {
  const color = tone === 'bad' ? C.bad : tone === 'warn' ? C.warn : tone === 'ok' ? C.ok : C.text1;
  const body = (
    <>
      <T v="sm" numberOfLines={2} style={onPress && { paddingRight: 18 }}>{label}</T>
      <T v="num" color={color} style={{ marginTop: 6 }} numberOfLines={1} adjustsFontSizeToFit>{value}</T>
      {foot ? <T v="xs" numberOfLines={2} style={{ marginTop: 4 }}>{foot}</T> : null}
    </>
  );
  if (!onPress) return <View style={[st.kpi, style]} accessible accessibilityLabel={`${label}: ${value}. ${foot || ''}`}>{body}</View>;
  return (
    <Press onPress={onPress} accessibilityRole="link" accessibilityLabel={`${label}: ${value}. ${foot || ''}`} accessibilityHint="Opens the matching records" style={[st.kpi, style]}>
      {body}
      <View style={st.kpiGo}><Icon name="arrowUpRight" size={16} color={C.gold400} /></View>
    </Press>
  );
}

export function Progress({ value = 0, color = C.gold400, height = 6, style }) {
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <View style={[{ height, borderRadius: height, backgroundColor: C.ink4, overflow: 'hidden' }, style]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <View style={{ width: `${v * 100}%`, height: '100%', backgroundColor: color, borderRadius: height }} />
    </View>
  );
}

export function ListRow({ title, sub, meta, left, right, onPress, onLongPress, selected, chevron, accessibilityLabel, style }) {
  const Wrap = onPress || onLongPress ? Press : View;
  return (
    <Wrap
      onPress={onPress} onLongPress={onLongPress} delayLongPress={320}
      accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={accessibilityLabel}
      accessibilityState={selected != null ? { selected } : undefined}
      style={[st.row, selected && st.rowSel, style]}
    >
      {left}
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        {typeof title === 'string' ? <T v="strong" numberOfLines={1}>{title}</T> : title}
        {sub ? (typeof sub === 'string' ? <T v="sm" numberOfLines={2}>{sub}</T> : sub) : null}
        {meta}
      </View>
      {right}
      {chevron ? <Icon name="chevRight" size={18} color={C.text4} /> : null}
    </Wrap>
  );
}

/** Single choice from a few options, inline (keeps form state inside one sheet). */
export function ChoiceChips({ label, options, value, onChange, error }) {
  return (
    <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {label ? <T v="label">{label}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => (
          <Chip key={String(o.value)} label={o.label} icon={o.icon} active={o.value === value} onPress={() => onChange(o.value)} />
        ))}
      </View>
      {error ? <View style={st.errRow}><Icon name="alertCircle" size={14} color={C.bad} /><T v="sm" color={C.bad} style={{ flex: 1 }}>{error}</T></View> : null}
    </View>
  );
}

export const Divider = ({ style }) => <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: C.line1 }, style]} />;

/** Equal-width grid that measures its own width (2 columns on phones, more on tablets). */
export function Grid({ cols = 2, wideCols, gap = S[3], children, style }) {
  const wide = useWide();
  const n = wide && wideCols ? wideCols : cols;
  const [w, setW] = useState(0);
  const items = React.Children.toArray(children).filter(Boolean);
  const cw = w ? (w - gap * (n - 1)) / n : 0;
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap }, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w ? items.map((c, i) => <View key={c.key ?? i} style={{ width: cw }}>{c}</View>) : null}
    </View>
  );
}

/** Two columns on tablets, stacked on phones. */
export function Columns({ children, gap = S[4] }) {
  const wide = useWide();
  const items = React.Children.toArray(children).filter(Boolean);
  if (!wide) return <View style={{ gap }}>{items}</View>;
  return <View style={{ flexDirection: 'row', gap, alignItems: 'flex-start' }}>{items.map((c, i) => <View key={i} style={{ flex: 1, gap }}>{c}</View>)}</View>;
}

export const st = StyleSheet.create({
  btn: {
    minHeight: 48, paddingHorizontal: S[5], borderRadius: R.sm, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: S[2], overflow: 'hidden',
  },
  btnSm: { minHeight: 38, paddingHorizontal: S[3] },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: R.pill, overflow: 'hidden' },
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: C.gold400, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.ink0 },
  badgeInline: { minWidth: 22, height: 20, paddingHorizontal: 6, borderRadius: 10, backgroundColor: C.gold400, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: F.uiB, fontSize: 10.5, lineHeight: 13 },
  chip: {
    minHeight: 36, paddingHorizontal: S[3], borderRadius: R.pill, borderWidth: 1, borderColor: C.line2, backgroundColor: C.ink2,
    flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden',
  },
  chipOn: { backgroundColor: C.gold400, borderColor: C.gold400 },
  tab: { fontVariant: ['tabular-nums'] },
  seg: { flexDirection: 'row', backgroundColor: C.ink2, borderRadius: R.sm, padding: 3, borderWidth: 1, borderColor: C.line1 },
  segItem: { flex: 1, minHeight: 38, borderRadius: R.xs + 2, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: S[2], overflow: 'hidden' },
  segOn: { backgroundColor: C.gold400 },
  input: {
    minHeight: 50, borderRadius: R.sm, borderWidth: 1, borderColor: C.line2, backgroundColor: C.ink1,
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: S[3], gap: S[2], overflow: 'hidden',
  },
  inputMulti: { minHeight: 104, alignItems: 'flex-start' },
  inputFocus: { borderColor: C.gold400 },
  inputErr: { borderColor: C.bad },
  inputText: { flex: 1, color: C.text1, fontFamily: 'Inter_400Regular', fontSize: 15.5, paddingVertical: 12 },
  inputTextMulti: { textAlignVertical: 'top', minHeight: 96 },
  errRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: S[4], paddingVertical: S[3] },
  panel: { backgroundColor: C.ink2, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1, overflow: 'hidden' },
  panelHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: S[4], paddingTop: S[4], paddingBottom: S[3], gap: S[3] },
  panelAction: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.pill, backgroundColor: C.ink3, alignSelf: 'flex-start' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  temp: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  client: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: R.xs, backgroundColor: C.gold900, borderWidth: StyleSheet.hairlineWidth, borderColor: C.gold700 },
  kpi: { backgroundColor: C.ink2, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line1, padding: S[4], minHeight: 112, overflow: 'hidden' },
  kpiGo: { position: 'absolute', top: S[3], right: S[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: S[3], paddingVertical: S[3], paddingHorizontal: S[4], minHeight: 60, overflow: 'hidden' },
  rowSel: { backgroundColor: C.goldA12 },
});
