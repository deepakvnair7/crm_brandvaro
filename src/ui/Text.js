import React from 'react';
import { Text as RNText } from 'react-native';
import { TYPE } from '../theme/tokens';

// One text component, one type scale. Font scaling stays on, capped so layouts hold.
export function T({ v = 'body', color, style, children, ...rest }) {
  return (
    <RNText maxFontSizeMultiplier={1.6} {...rest} style={[TYPE[v], color ? { color } : null, style]}>
      {children}
    </RNText>
  );
}
