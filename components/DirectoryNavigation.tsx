import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { router } from "expo-router";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { initials } from "../lib/customer-directory";

export type Section = "customers" | "shared" | "help" | "account";

const version = Constants.expoConfig?.version || "2.0.1";
const pressedStyle = ({ pressed }: { pressed: boolean }) => [
  s.action,
  pressed && { opacity: 0.72 },
];

export function DirectoryNavigation({
  railWidth,
  name,
  email,
  onHome,
  section = "customers",
  interior = false,
  onNavigationBlocked,
}: {
  railWidth: number;
  name: string;
  email: string;
  onHome: () => void;
  section?: Section;
  interior?: boolean;
  onNavigationBlocked?: () => void;
}) {
  const wide = railWidth > 0;
  const selected = (key: Section) => ({ selected: section === key });
  const action =
    (key: Section) =>
    ({ pressed }: { pressed: boolean }) => [
      s.action,
      section === key && s.active,
      pressed && { opacity: 0.72 },
    ];
  const brand = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Walkthrough AI customers"
      onPress={onNavigationBlocked ?? onHome}
      style={pressedStyle}
    >
      <Image
        accessible={false}
        source={require("../assets/images/icon.png")}
        style={{
          width: wide ? 39 : 33,
          height: wide ? 39 : 33,
          borderRadius: 9,
        }}
      />
      <Text
        numberOfLines={interior && !wide ? 1 : 2}
        adjustsFontSizeToFit
        minimumFontScale={0.72}
        style={[
          s.brand,
          !wide
            ? { fontSize: interior ? 17 : 19 }
            : railWidth < 260 && { fontSize: 16 },
        ]}
      >
        Walkthrough AI
      </Text>
    </Pressable>
  );
  const account = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Account and settings, ${name}, ${email}`}
      accessibilityState={selected("account")}
      onPress={onNavigationBlocked ?? (() => router.navigate("/account"))}
      style={action("account")}
    >
      <View style={s.avatar}>
        <Text style={s.letters} maxFontSizeMultiplier={1.2}>
          {initials(name)}
        </Text>
      </View>
      {wide && (
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.label} numberOfLines={2}>
            {name}
          </Text>
          <Text
            style={[s.secondary, section === "account" && { color: "white" }]}
          >
            Account
          </Text>
        </View>
      )}
      {wide && <Ionicons name="chevron-forward" size={17} color="#DBE8FF" />}
    </Pressable>
  );
  const shared = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Shared walkthroughs & invitations"
      accessibilityState={selected("shared")}
      onPress={onNavigationBlocked ?? (() => router.navigate("/shared"))}
      style={action("shared")}
    >
      <Ionicons name="people-outline" size={23} color="white" />
      {(wide || !interior) && (
        <Text style={[s.label, !wide && { fontSize: 14 }]}>
          Shared walkthroughs &amp; invitations
        </Text>
      )}
    </Pressable>
  );
  const help = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Help & Feedback"
      accessibilityState={selected("help")}
      onPress={onNavigationBlocked ?? (() => router.navigate("/help-feedback"))}
      style={action("help")}
    >
      <Ionicons name="help-circle-outline" size={24} color="white" />
      {wide && <Text style={s.label}>Help &amp; Feedback</Text>}
    </Pressable>
  );
  if (!wide)
    return (
      <View style={[s.bar, interior && { paddingBottom: 4 }]}>
        <View style={s.row}>
          <View style={{ flex: 1 }}>{brand}</View>
          {interior && shared}
          {help}
          {account}
        </View>
        {!interior && shared}
      </View>
    );
  return (
    <ScrollView
      style={{
        width: railWidth,
        flexGrow: 0,
        flexShrink: 0,
        backgroundColor: navy,
      }}
      contentContainerStyle={s.rail}
    >
      {brand}
      <View style={s.current}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={selected("customers")}
          onPress={onNavigationBlocked ?? onHome}
          style={action("customers")}
        >
          <Ionicons name="business-outline" size={22} color="white" />
          <Text style={s.label}>Customers</Text>
        </Pressable>
      </View>
      {shared}
      <View style={{ flexGrow: 1, minHeight: 32 }} />
      {help}
      <View style={s.profile}>{account}</View>
      <Text style={[s.secondary, { padding: 11 }]}>Version {version}</Text>
    </ScrollView>
  );
}

const navy = "#081831";
const s = StyleSheet.create({
  rail: { flexGrow: 1, paddingHorizontal: 13, paddingVertical: 26 },
  bar: { backgroundColor: navy, paddingHorizontal: 6, paddingTop: 4 },
  row: { flexDirection: "row", alignItems: "center" },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingVertical: 7,
    paddingHorizontal: 11,
  },
  active: { backgroundColor: "#0756DA", borderRadius: 9 },
  current: {
    marginTop: 38,
    marginBottom: 8,
    borderRadius: 9,
    paddingVertical: 3,
  },
  brand: {
    color: "white",
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.55,
    flexShrink: 1,
  },
  label: { color: "white", fontSize: 16, fontWeight: "600", flexShrink: 1 },
  secondary: { color: "#BCCCE3", fontSize: 13, marginTop: 3 },
  profile: {
    borderTopWidth: 1,
    borderColor: "#354760",
    paddingTop: 14,
    marginTop: 10,
  },
  avatar: {
    width: 37,
    height: 37,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2369CF",
  },
  letters: { fontSize: 15, color: "white", fontWeight: "700" },
});
