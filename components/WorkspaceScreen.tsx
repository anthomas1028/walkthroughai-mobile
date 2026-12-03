import type { PropsWithChildren } from "react";
import { router } from "expo-router";
import {
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../contexts/AuthContext";
import { palette } from "../constants/workspace";
import { directoryLayout } from "../lib/customer-directory";
import { DirectoryNavigation, type Section } from "./DirectoryNavigation";

// Keep the same screen subtree mounted when the device rotates. The screen owns
// its scroll position, back action, unsaved form state and full-screen modals.
export function WorkspaceScreen({
  children,
  section = "customers",
  style,
  onNavigationBlocked,
}: PropsWithChildren<{
  section?: Section;
  onNavigationBlocked?: () => void;
  style?: StyleProp<ViewStyle>;
}>) {
  const { width, height, fontScale } = useWindowDimensions();
  const { railWidth } = directoryLayout(width, fontScale);
  const { session, workspace } = useAuth();
  const email = session?.user.email || "";
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: palette.navy }}
      edges={["top", "left", "right"]}
    >
      <View style={{ flex: 1, flexDirection: railWidth ? "row" : "column" }}>
        {(railWidth > 0 || height >= 440) && (
          <DirectoryNavigation
            railWidth={railWidth}
            name={workspace?.name || email || "Account"}
            email={email}
            section={section}
            onNavigationBlocked={onNavigationBlocked}
            interior
            onHome={() => router.navigate("/")}
          />
        )}
        <SafeAreaView
          edges={["bottom"]}
          style={[
            style,
            {
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              backgroundColor: palette.canvas,
            },
          ]}
        >
          {children}
        </SafeAreaView>
      </View>
    </SafeAreaView>
  );
}
