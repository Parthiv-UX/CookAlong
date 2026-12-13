/**
 * A ScrollView that shows when there is more below: a soft fade and a small "More" pill at the bottom edge.
 * Used where a step's ingredients can run past the controls on short phones, so nothing is silently cut off.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { color, radius } from '../theme';
import { Icon } from './icons';
import { T } from './ds';

export function ScrollFade({ children, resetKey, ...rest }: ScrollViewProps & { children: React.ReactNode; resetKey?: string | number }) {
  const ref = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [box, setBox] = useState(0);
  const [content, setContent] = useState(0);
  const [y, setY] = useState(0);
  React.useEffect(() => {
    ref.current?.scrollTo({ y: 0, animated: false });
    setY(0);
  }, [resetKey]);
  const more = content - box - y > 12;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={ref}
        {...rest}
        style={{ flex: 1 }}
        scrollEventThrottle={32}
        onLayout={(e) => setBox(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => setContent(h)}
        onScroll={(e) => setY(e.nativeEvent.contentOffset.y)}
      >
        {children}
      </ScrollView>
      {more ? (
        <View pointerEvents="box-none" style={s.wrap}>
          <Svg pointerEvents="none" width="100%" height={40} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="f" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color.background} stopOpacity="0" />
                <Stop offset="1" stopColor={color.background} stopOpacity="1" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="40" fill="url(#f)" />
          </Svg>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scroll down for more"
            onPress={() => ref.current?.scrollTo({ y: y + box * 0.7, animated: true })}
            style={s.pill}
          >
            <T v="caption" maxFontSizeMultiplier={1.1} style={{ color: color.text }}>More</T>
            <Icon name="chev_down" size={14} color={color.text} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 40, alignItems: 'flex-end', paddingRight: 4, justifyContent: 'flex-end', paddingBottom: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 10, height: 24, borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: 1, borderColor: color.divider },
});
