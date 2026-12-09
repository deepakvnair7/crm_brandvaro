import React, { useEffect, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, R, S } from '../theme/tokens';
import { T } from './Text';
import { Icon } from './Icon';
import { Button, IconButton, Press } from './primitives';
import { ms } from '../lib/prefs';
import { num } from '../lib/format';

// One bottom sheet for the whole app. Opening a sheet while one is showing swaps its content,
// which is how multi-step flows (status → lost reason) work.
let host = null;

/** openSheet(<Content/>, { title, sub }) */
export function openSheet(content, opts = {}) { host?.open({ content, ...opts }); }
export function closeSheet() { host?.close(); }

export function SheetHost() {
  const [sheet, setSheet] = useState(null);
  const [visible, setVisible] = useState(false);
  const y = useRef(new Animated.Value(1)).current;
  const gen = useRef(0);
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();

  useEffect(() => {
    host = {
      open(s) {
        gen.current++;
        y.stopAnimation();
        setSheet({ ...s, key: gen.current });
        setVisible(true);
        Animated.timing(y, { toValue: 0, duration: ms(240), useNativeDriver: true }).start();
      },
      close() {
        const g = ++gen.current;
        Animated.timing(y, { toValue: 1, duration: ms(180), useNativeDriver: true }).start(() => {
          if (gen.current !== g) return; // another sheet opened meanwhile
          setVisible(false);
          setSheet(null);
        });
      },
    };
    return () => { host = null; };
  }, [y]);

  const close = () => host?.close();
  const sheetW = Math.min(width, 640);

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <View style={st.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, st.scrim, { opacity: y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.kav} pointerEvents="box-none">
          <Animated.View
            accessibilityViewIsModal
            style={[st.sheet, {
              width: sheetW, maxHeight: height * 0.9, paddingBottom: insets.bottom + S[3],
              transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }],
            }]}
          >
            <View style={st.grab} />
            {sheet?.title ? (
              <View style={st.head}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="h2" accessibilityRole="header">{sheet.title}</T>
                  {sheet.sub ? <T v="sm">{sheet.sub}</T> : null}
                </View>
                <IconButton icon="x" label="Close" onPress={close} color={C.text3} />
              </View>
            ) : null}
            <ScrollView key={sheet?.key} keyboardShouldPersistTaps="handled" contentContainerStyle={st.body} bounces={false}>
              {sheet?.content}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/** A list of choices. options: [{ value, label, hint, icon, iconColor, count, disabled, tone }] */
export function openMenu({ title, sub, options, value, onPick }) {
  openSheet(<MenuList options={options} value={value} onPick={(v) => { closeSheet(); onPick(v); }} />, { title, sub });
}

export function MenuList({ options, value, onPick }) {
  return (
    <View style={{ marginHorizontal: -S[5] }}>
      {options.map((o) => {
        const on = Array.isArray(value) ? value.includes(o.value) : o.value === value;
        return (
          <Press
            key={String(o.value)} onPress={o.disabled ? undefined : () => onPick(o.value)} disabled={o.disabled}
            accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!o.disabled }}
            accessibilityLabel={[o.label, o.hint, o.count != null ? `${o.count}` : null].filter(Boolean).join('. ')}
            style={[st.opt, on && st.optOn, o.disabled && { opacity: 0.45 }]}
          >
            {o.icon ? <Icon name={o.icon} size={20} color={o.iconColor || (o.tone === 'danger' ? C.bad : C.text3)} /> : null}
            {o.swatch ? <View style={[st.swatch, { backgroundColor: o.swatch }]} /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <T v="strong" color={o.tone === 'danger' ? C.bad : C.text1}>{o.label}</T>
              {o.hint ? <T v="sm">{o.hint}</T> : null}
            </View>
            {o.count != null ? <T v="sm" style={{ fontVariant: ['tabular-nums'] }}>{num(o.count)}</T> : null}
            {on ? <Icon name="check" size={20} color={C.gold400} /> : null}
          </Press>
        );
      })}
    </View>
  );
}

/** Confirmation for consequential actions. onConfirm may be async; the sheet closes when it succeeds. */
export function confirmSheet({ title, body, confirmLabel, tone = 'danger', onConfirm }) {
  openSheet(<Confirm body={body} confirmLabel={confirmLabel} tone={tone} onConfirm={onConfirm} />, { title });
}

function Confirm({ body, confirmLabel, tone, onConfirm }) {
  return (
    <View style={{ gap: S[5] }}>
      {typeof body === 'string' ? <T v="body">{body}</T> : body}
      <View style={{ flexDirection: 'row', gap: S[3] }}>
        <Button variant="secondary" label="Cancel" onPress={closeSheet} style={{ flex: 1 }} />
        <Button
          variant={tone === 'danger' ? 'danger' : 'primary'} label={confirmLabel} style={{ flex: 1 }}
          onPress={async () => { const ok = await onConfirm(); if (ok !== false) closeSheet(); }}
        />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { backgroundColor: C.scrim },
  kav: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    backgroundColor: C.ink2, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2, borderBottomWidth: 0,
  },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.ink4, marginTop: S[2], marginBottom: S[1] },
  head: { flexDirection: 'row', alignItems: 'center', gap: S[2], paddingLeft: S[5], paddingRight: S[2], paddingTop: S[2], paddingBottom: S[3] },
  body: { paddingHorizontal: S[5], paddingBottom: S[4], gap: S[4] },
  opt: { flexDirection: 'row', alignItems: 'center', gap: S[3], minHeight: 56, paddingHorizontal: S[5], paddingVertical: S[2], overflow: 'hidden' },
  optOn: { backgroundColor: C.goldA08 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
});
