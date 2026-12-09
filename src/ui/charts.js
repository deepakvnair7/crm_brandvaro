// Charts: one hue (gold) per chart, one axis, thin marks with 4px rounded data ends,
// recessive grid, values in text inks, tap or drag to inspect any mark.
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { C, R, S } from '../theme/tokens';
import { T } from './Text';
import { Icon } from './Icon';
import { Press } from './primitives';
import { num } from '../lib/format';

function useWidth() {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}

function niceMax(v) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

// Rounded only at the data end; anchored square to the baseline.
function barPath(x, y, w, h) {
  if (h <= 0 || w <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function touchIndex(e, w, n) {
  const x = e.nativeEvent.locationX;
  return Math.max(0, Math.min(n - 1, Math.floor((x / Math.max(1, w)) * n)));
}

/** Caption row above a chart: the inspected value, or a summary; optional link to the records. */
function Caption({ text, action }) {
  return (
    <View style={st.caption}>
      <T v="smS" color={C.text1} style={{ flex: 1 }} numberOfLines={1}>{text}</T>
      {action ? (
        <Press onPress={action.onPress} hitSlop={10} accessibilityRole="link" style={st.capAction}>
          <T v="smS" color={C.gold300}>{action.label}</T>
          <Icon name="chevRight" size={14} color={C.gold300} />
        </Press>
      ) : null}
    </View>
  );
}

/**
 * Vertical bars. data: [{ label, value }]. Tap a bar to read it; `onOpen(i)` adds a link
 * to exactly the records behind that bar.
 */
export function ColumnChart({ data, height = 128, summary, format = (v) => num(v), xTicks = [], onOpen, openLabel = 'See leads', accessibilityLabel, mutedFrom }) {
  const [w, onLayout] = useWidth();
  const [sel, setSel] = useState(null);
  const n = data.length;
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
  const plotH = height - 18;
  const gap = n > 40 ? 1 : 2;
  const bw = w ? (w - gap * (n - 1)) / n : 0;
  const s = sel != null ? data[sel] : null;
  return (
    <View>
      <Caption text={s ? `${s.label}: ${format(s.value)}` : summary} action={s && onOpen && s.value ? { label: openLabel, onPress: () => onOpen(sel) } : null} />
      <View
        accessible accessibilityLabel={accessibilityLabel}
        onLayout={onLayout} style={{ height }}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => setSel(touchIndex(e, w, n))} onResponderMove={(e) => setSel(touchIndex(e, w, n))}
        onResponderTerminationRequest={() => true}
      >
        {w ? (
          <Svg width={w} height={height}>
            <Line x1={0} x2={w} y1={plotH / 2} y2={plotH / 2} stroke={C.line1} strokeWidth={1} strokeDasharray="2 4" />
            {data.map((d, i) => {
              const h = d.value ? Math.max(2, (d.value / max) * plotH) : 0;
              const x = i * (bw + gap);
              const muted = mutedFrom != null && i >= mutedFrom;
              const fill = sel === i ? C.gold200 : muted ? C.ink4 : C.gold400;
              return <Path key={i} d={barPath(x, plotH - h, bw, h)} fill={fill} opacity={sel != null && sel !== i ? 0.55 : 1} />;
            })}
            <Line x1={0} x2={w} y1={plotH + 0.5} y2={plotH + 0.5} stroke={C.line2} strokeWidth={1} />
          </Svg>
        ) : null}
        {w ? xTicks.map((t) => (
          <T key={t.i} v="xs" style={[st.tick, { left: Math.min(w - 40, Math.max(0, t.i * (bw + gap) - 4)) }]}>{t.text}</T>
        )) : null}
      </View>
    </View>
  );
}

/** Single-series line with a soft area. points: [{ t, v, label }]. Drag to inspect. */
export function LineChart({ points, height = 150, summary, format = (v) => num(v), accessibilityLabel, onOpen, openLabel }) {
  const [w, onLayout] = useWidth();
  const [sel, setSel] = useState(null);
  const n = points.length;
  const max = niceMax(Math.max(1, ...points.map((p) => p.v)));
  const top = 8, bottom = 20, plotH = height - top - bottom;
  const xs = (i) => (n <= 1 ? w / 2 : (i / (n - 1)) * (w - 8) + 4);
  const ys = (v) => top + plotH - (v / max) * plotH;
  const path = useMemo(() => {
    if (!w || !n) return { line: '', area: '' };
    const pts = points.map((p, i) => [xs(i), ys(p.v)]);
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
    const area = `${line}L${pts[n - 1][0]},${top + plotH}L${pts[0][0]},${top + plotH}Z`;
    return { line, area };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, w, max]);
  const s = sel != null ? points[sel] : null;
  const idx = (e) => Math.max(0, Math.min(n - 1, Math.round(((e.nativeEvent.locationX - 4) / Math.max(1, w - 8)) * (n - 1))));
  return (
    <View>
      <Caption text={s ? `${s.label}: ${format(s.v)}` : summary} action={s && onOpen ? { label: openLabel, onPress: () => onOpen(sel) } : null} />
      <View
        accessible accessibilityLabel={accessibilityLabel}
        onLayout={onLayout} style={{ height }}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => setSel(idx(e))} onResponderMove={(e) => setSel(idx(e))}
        onResponderTerminationRequest={() => true}
      >
        {w && n ? (
          <Svg width={w} height={height}>
            <Defs>
              <LinearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={C.gold400} stopOpacity="0.26" />
                <Stop offset="1" stopColor={C.gold400} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            {[0, 0.5, 1].map((f) => <Line key={f} x1={0} x2={w} y1={top + plotH * f} y2={top + plotH * f} stroke={f === 1 ? C.line2 : C.line1} strokeWidth={1} strokeDasharray={f === 1 ? undefined : '2 4'} />)}
            <Path d={path.area} fill="url(#wash)" />
            <Path d={path.line} stroke={C.gold400} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {s ? (
              <>
                <Line x1={xs(sel)} x2={xs(sel)} y1={top} y2={top + plotH} stroke={C.line3} strokeWidth={1} />
                <Circle cx={xs(sel)} cy={ys(s.v)} r={5} fill={C.gold200} stroke={C.ink2} strokeWidth={2} />
              </>
            ) : null}
          </Svg>
        ) : null}
        {w && n ? (
          <>
            <T v="xs" style={[st.yTick, { top: top - 2 }]}>{format(max)}</T>
            <T v="xs" style={[st.tick, { left: 0 }]}>{points[0].label}</T>
            <T v="xs" style={[st.tick, { right: 0 }]}>{points[n - 1].label}</T>
          </>
        ) : null}
      </View>
    </View>
  );
}

/** Ranked horizontal bars; every row can link to its records. rows: [{ key, label, value, display, sub, onPress }] */
export function BarList({ rows, max, format = (v) => num(v) }) {
  const m = max || Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={{ gap: 2 }}>
      {rows.map((r) => {
        const body = (
          <>
            <View style={st.blTop}>
              <T v="bodyM" color={C.text2} style={{ flex: 1 }} numberOfLines={1}>{r.label}</T>
              <T v="smS" color={C.text1} style={st.tabular}>{r.display ?? format(r.value)}</T>
              {r.onPress ? <Icon name="chevRight" size={14} color={C.text4} /> : null}
            </View>
            <View style={st.track}><View style={[st.fill, { width: `${Math.max(r.value ? 1.5 : 0, (r.value / m) * 100)}%` }]} /></View>
            {r.sub ? <T v="xs" numberOfLines={1}>{r.sub}</T> : null}
          </>
        );
        return r.onPress ? (
          <Press key={r.key ?? r.label} onPress={r.onPress} accessibilityRole="link" accessibilityLabel={`${r.label}: ${r.display ?? format(r.value)}. ${r.sub || ''}`} style={st.blRow}>{body}</Press>
        ) : (
          <View key={r.key ?? r.label} style={st.blRow} accessible accessibilityLabel={`${r.label}: ${r.display ?? format(r.value)}. ${r.sub || ''}`}>{body}</View>
        );
      })}
    </View>
  );
}

/** Funnel as left-anchored bars, each stage linked to its filtered list. stages: [{ label, value, onPress }] */
export function Funnel({ stages }) {
  const first = stages[0]?.value || 0;
  return (
    <View style={{ gap: S[2] }}>
      {stages.map((s, i) => {
        const prev = i ? stages[i - 1].value : null;
        const step = prev ? s.value / prev : null;
        return (
          <Press key={s.label} onPress={s.onPress} accessibilityRole="link"
            accessibilityLabel={`${s.label}: ${num(s.value)}${step != null ? `, ${Math.round(step * 100)}% of the previous step` : ''}`}
            style={st.fRow}
          >
            <View style={st.blTop}>
              <T v="bodyM" color={C.text2} style={{ flex: 1 }}>{s.label}</T>
              <T v="strong" style={st.tabular}>{num(s.value)}</T>
              <Icon name="chevRight" size={14} color={C.text4} />
            </View>
            <View style={[st.track, { height: 10 }]}>
              <View style={[st.fill, { height: 10, width: `${first ? Math.max(s.value ? 1.5 : 0, (s.value / first) * 100) : 0}%`, opacity: 1 - i * 0.1 }]} />
            </View>
            {step != null ? <T v="xs">{Math.round(step * 100)}% of the previous step{first ? `, ${Math.round((s.value / first) * 1000) / 10}% of all` : ''}</T> : null}
          </Press>
        );
      })}
    </View>
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hr = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;

/** Day × hour arrivals. Sequential gold: brighter means more leads. Tap a cell to read it. */
export function Heatmap({ grid, unit = 'leads', accessibilityLabel }) {
  const [w, onLayout] = useWidth();
  const [sel, setSel] = useState(null);
  const lab = 32, gap = 2, ch = 15;
  const cw = w ? (w - lab - gap * 23) / 24 : 0;
  const max = Math.max(1, ...grid.flat());
  const s = sel ? grid[sel[0]][sel[1]] : null;
  const pick = (e) => {
    const { locationX: x, locationY: y } = e.nativeEvent;
    const c = Math.floor((x - lab) / (cw + gap)), r = Math.floor(y / (ch + gap));
    if (c >= 0 && c < 24 && r >= 0 && r < 7) setSel([r, c]);
  };
  return (
    <View>
      <Caption text={sel ? `${DAYS[sel[0]]}, ${hr(sel[1])} to ${hr((sel[1] + 1) % 24)}: ${num(s)} ${unit}` : 'Tap a cell to read it. Brighter means more leads.'} />
      <View accessible accessibilityLabel={accessibilityLabel} onLayout={onLayout} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick} onResponderTerminationRequest={() => true}>
        {w ? (
          <Svg width={w} height={7 * (ch + gap)}>
            {grid.map((row, r) => row.map((v, c) => (
              <Rect key={`${r}-${c}`} x={lab + c * (cw + gap)} y={r * (ch + gap)} width={cw} height={ch} rx={2}
                fill={v ? mix(C.ink3, C.gold300, Math.sqrt(v / max)) : C.ink2}
                stroke={sel && sel[0] === r && sel[1] === c ? C.white : 'none'} strokeWidth={1.5}
              />
            )))}
          </Svg>
        ) : null}
        {w ? DAYS.map((d, r) => <T key={d} v="xs" style={{ position: 'absolute', left: 0, top: r * (ch + gap) - 1 }}>{d}</T>) : null}
      </View>
      {w ? (
        <View style={{ height: 16, marginTop: 4 }}>
          {[0, 6, 12, 18].map((h) => <T key={h} v="xs" style={{ position: 'absolute', left: lab + h * (cw + gap) }}>{hr(h)}</T>)}
        </View>
      ) : null}
    </View>
  );
}

export function Sparkline({ data, width = 96, height = 28, color = C.gold400 }) {
  if (!data?.length) return null;
  const max = Math.max(1, ...data);
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, data.length - 1)) * (width - 4) + 2).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`).join('');
  return (
    <Svg width={width} height={height} accessibilityElementsHidden importantForAccessibility="no">
      <Path d={d} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

const st = StyleSheet.create({
  caption: { flexDirection: 'row', alignItems: 'center', gap: S[2], minHeight: 28, marginBottom: S[2] },
  capAction: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 2 },
  tick: { position: 'absolute', bottom: 0 },
  yTick: { position: 'absolute', left: 0, backgroundColor: C.ink2, paddingRight: 4 },
  tabular: { fontVariant: ['tabular-nums'] },
  blRow: { paddingVertical: S[2], gap: 6, borderRadius: R.xs },
  blTop: { flexDirection: 'row', alignItems: 'center', gap: S[2] },
  track: { height: 6, borderRadius: 3, backgroundColor: C.ink3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.gold400 },
  fRow: { gap: 6, paddingVertical: S[1] },
});
