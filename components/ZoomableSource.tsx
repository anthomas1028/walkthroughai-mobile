import { Image as CachedImage } from 'expo-image';
import { useState, type RefObject } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

type Props = {
  uri: string;
  previewUri?: string;
  headers?: Record<string, string>;
  isZoomed?: RefObject<boolean>;
};

export function ZoomableSource({ uri, previewUri, headers, isZoomed }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setStatus('loading');
    setAttempt(value => value + 1);
  };
  return <View style={styles.container}>
    {status === 'failed' ? (
      <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
        <Text style={styles.message}>Original unavailable · Tap to retry</Text>
      </Pressable>
    ) : (
      <Text style={styles.message}>{status === 'loading' && previewUri ? 'Loading original…' : 'Pinch to zoom'}</Text>
    )}
    <View style={styles.container} onLayout={e => setSize(e.nativeEvent.layout)}>
      {size.width > 0 && size.height > 0 && (
        <ScrollView key={uri} centerContent minimumZoomScale={1} maximumZoomScale={5}
          showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
          scrollEventThrottle={16} onScroll={e => {
            if (isZoomed) isZoomed.current = (e.nativeEvent.zoomScale || 1) > 1.05;
          }} style={styles.container}>
          <View style={{ width: size.width, height: size.height }}>
            {previewUri && status !== 'ready' && (
              <CachedImage source={{ uri: previewUri }} cachePolicy="memory-disk" contentFit="contain"
                style={StyleSheet.absoluteFill} accessible={false} />
            )}
            <Image key={attempt} source={{ uri, headers }} accessibilityLabel="Source inventory photo"
              resizeMode="contain" onLoad={() => setStatus('ready')} onError={() => setStatus('failed')}
              style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: status === 'ready' ? 1 : 0 }]} />
          </View>
        </ScrollView>
      )}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0 },
  message: { color: '#BFDBFE', fontSize: 13, textAlign: 'center', padding: 8 },
  retry: { minHeight: 44, justifyContent: 'center' },
});
