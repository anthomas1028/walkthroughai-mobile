import { router } from "expo-router";
import { Text, View, Pressable } from "react-native";
export function StudioSwitch({ studio = false }: { studio?: boolean }) {
  return (
    <View
      style={{ backgroundColor: "#102E50", alignItems: "center", padding: 7 }}
    >
      <View
        style={{ flexDirection: "row", width: "100%", maxWidth: 360, gap: 4 }}
      >
        {["Work", "Studio"].map((label, i) => {
          const active = studio === !!i;
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              disabled={active}
              onPress={() =>
                i
                  ? router.push("/studio" as never)
                  : router.canGoBack()
                    ? router.back()
                    : router.replace("/")
              }
              style={{
                flex: 1,
                paddingVertical: 11,
                borderRadius: 9,
                backgroundColor: active ? "white" : "transparent",
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "700",
                  textAlign: "center",
                  color: active ? "#123355" : "#E3ECFA",
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
