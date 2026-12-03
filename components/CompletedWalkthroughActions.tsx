import { palette } from "../constants/workspace";
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

export function CompletedWalkthroughActions({ remainingCount, recipientEmail, busy, onView, onEmail, onDone }: {
  remainingCount: number; recipientEmail: string; busy: boolean;
  onView: () => void; onEmail: () => void; onDone: () => void;
}) {
  return <View style={{ gap: 6 }}>
    <Text style={{ color: palette.success, fontSize: 13, fontWeight: '700' }}>✓ Report saved</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {[{ label: 'View Report', action: onView, color: palette.success }, { label: 'Email', action: onEmail, color: palette.blue }, { label: 'Done', action: onDone, color: palette.navy }].map(({ label, action, color }) =>
        <Pressable key={label} accessibilityRole="button" accessibilityLabel={label === 'Email' ? `Email report to ${recipientEmail || 'your account email'}` : label} disabled={busy} onPress={action}
          style={{ flex: 1, minWidth: 76, minHeight: 44, paddingHorizontal: 6, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: color, borderRadius: 10, opacity: busy ? .5 : 1 }}>
          {busy && label === 'Email' ? <ActivityIndicator color={palette.paper} /> : <Text style={{ color: palette.paper, fontSize: 13, fontWeight: '700', textAlign: 'center' }}>{label}</Text>}
        </Pressable>)}
    </View>
    <Text style={{ color: palette.muted, fontSize: 13 }}>Email to {recipientEmail || 'account email unavailable'}</Text>
  </View>;
}
