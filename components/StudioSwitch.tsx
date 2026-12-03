import { router } from "expo-router";
import { Text, View, Pressable } from "react-native";

export function StudioSwitch({ studio = false }: { studio?: boolean }) {
  return (
    <View
      style={{
        backgroundColor: "#102E50",
        alignItems: "center",
        paddingHorizontal: 16,
        paddingVertical: 8,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          width: "100%",
          maxWidth: 306,
          padding: 3,
          borderRadius: 13,
          backgroundColor: "#234363",
        }}
      >
        {["Work", "Studio"].map((label, i) => {
          const active = studio === !!i;
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              aria-selected={active}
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
                minHeight: 44,
                justifyContent: "center",
                paddingVertical: 6,
                borderRadius: 10,
                backgroundColor: active ? "white" : "transparent",
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "600",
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
