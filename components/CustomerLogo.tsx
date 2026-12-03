import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { brandFor, initials } from "../lib/customer-directory";

const marks = {
  jasper: require("../assets/customer-logos/jasper.png"),
  pepsi: require("../assets/customer-logos/pepsi.png"),
  tat: require("../assets/customer-logos/tat.png"),
  weldco: require("../assets/customer-logos/weldco.png"),
};

// Never overwrite a customer's file. Local defaults are for display only.
export function CustomerLogo({ name, uri, size }: { name: string; uri?: string | null; size: number }) {
  const brand = brandFor(name);
  const [failed, setFailed] = useState<string | null>(null);
  const uploaded = uri && failed !== uri ? uri : null;
  const source = uploaded ? { uri: uploaded } : brand ? marks[brand] : null;
  return (
    <View style={s.surface} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {source ? (
        <Image
          key={uploaded || brand}
          accessible={false}
          source={source}
          resizeMode="contain"
          onError={uploaded ? () => setFailed(uploaded) : undefined}
          style={size <= 76 ? s.small : s.large}
        />
      ) : (
        <View style={[s.badge, { width: size, height: size, borderRadius: size * 0.24 }]}>
          <Text maxFontSizeMultiplier={1.15} style={[s.initials, { fontSize: size * 0.44 }]}>
            {initials(name)}
          </Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  surface: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "white" },
  small: { width: "86%", height: "82%" },
  large: { width: "76%", height: "73%" },
  badge: { alignItems: "center", justifyContent: "center", backgroundColor: "#EEEAFE" },
  initials: { fontWeight: "700", color: "#5944B5" },
});
