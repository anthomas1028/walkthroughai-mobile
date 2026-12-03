import { Pressable, Text, View, TextInput, StyleSheet } from "react-native";
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F3F7FB" },
  wrap: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 650,
    padding: 18,
    gap: 16,
    paddingTop: 23,
    paddingBottom: 48,
  },
  title: {
    color: "#102E50",
    fontSize: 27,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  h: { color: "#132F4B", fontSize: 19, fontWeight: "700" },
  label: { color: "#233D59", fontSize: 15, fontWeight: "600" },
  text: { color: "#465D74", fontSize: 15, lineHeight: 22 },
  warning: {
    color: "#854606",
    backgroundColor: "#FFF1CF",
    padding: 12,
    lineHeight: 20,
    borderRadius: 9,
  },
  card: {
    backgroundColor: "white",
    padding: 18,
    gap: 13,
    borderWidth: 1,
    borderColor: "#D8E2EF",
    borderRadius: 16,
  },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 9 },
  input: {
    padding: 12,
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#B9C9DA",
    borderRadius: 9,
    backgroundColor: "white",
    fontSize: 16,
    color: "#112F4F",
  },
  button: {
    paddingHorizontal: 15,
    paddingVertical: 13,
    minHeight: 44,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#E7EFF9",
  },
  photo: {
    width: "100%",
    height: 300,
    backgroundColor: "#EDF2F8",
    borderRadius: 9,
  },
});
export function Button({
  title,
  on,
  primary,
  disabled,
  danger,
}: {
  title: string;
  on: () => void;
  primary?: boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={on}
      style={({ pressed }) => [
        s.button,
        primary && {
          backgroundColor: "#0859CC",
          minHeight: 49,
          justifyContent: "center",
        },
        danger && { backgroundColor: "#FBEAEC" },
        (pressed || disabled) && { opacity: 0.5 },
      ]}
    >
      <Text
        style={{
          fontWeight: "700",
          fontSize: 15,
          color: danger ? "#9C2233" : primary ? "white" : "#10477D",
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Field({
  label,
  value,
  on,
  multi = false,
  money = false,
  placeholder,
}: {
  label: string;
  value: string;
  on: (v: string) => void;
  multi?: boolean;
  money?: boolean;
  placeholder?: string;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor="#64798E"
        style={[s.input, multi && { minHeight: 70, textAlignVertical: "top" }]}
        autoCapitalize="none"
        autoCorrect={false}
        multiline={multi}
        keyboardType={money ? "decimal-pad" : "default"}
        value={value}
        onChangeText={on}
      />
    </View>
  );
}
