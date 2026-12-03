import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, Platform } from "react-native";
import { presets, type Catalog, type Template } from "../lib/studio/model";
import { s } from "./StudioControls";

type Icon = keyof typeof Ionicons.glyphMap;
const details: Record<string, [Icon, string, string]> = {
  "Equipment serials": [
    "barcode-outline",
    "Serial numbers",
    "Asset tag, device and serial number",
  ],
  "Spreadsheet cleanup": [
    "grid-outline",
    "Spreadsheet cleanup",
    "Trim spaces and flag duplicate rows",
  ],
  "Photo transcription": [
    "document-text-outline",
    "Photo to text",
    "One row per photo or PDF page",
  ],
  "Product labels": [
    "pricetag-outline",
    "Product labels",
    "Brand, model, part number and count",
  ],
  "Custom columns": [
    "options-outline",
    "Custom columns",
    "Choose your own spreadsheet fields",
  ],
};
const blue = "#0955BC";
const muted = "#53697F";
export function ProjectTypes({
  templates,
  selected,
  choose,
}: {
  templates: Template[];
  selected: Template;
  choose: (t: Template) => void;
}) {
  function group(items: Template[], saved: boolean) {
    return (
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={saved ? "Saved templates" : "Project type"}
        style={p.list}
      >
        {items.map((t, i) => {
          const active = t === selected;
          const [icon, title, description]: [Icon, string, string] = saved
            ? ["layers-outline", t.name, t.fields.join(", ")]
            : details[t.name];
          return (
            <Pressable
              key={t.name}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              aria-checked={active}
              accessibilityLabel={title}
              accessibilityHint={description}
              onPress={() => choose(t)}
              style={({ pressed }) => [
                p.line,
                i > 0 && p.divider,
                active && p.selected,
                pressed && p.pressed,
              ]}
            >
              <Ionicons name={icon} size={23} color={active ? blue : muted} />
              <View style={p.copy}>
                <Text style={[p.name, active && { color: blue }]}>{title}</Text>
                <Text style={p.detail} numberOfLines={saved ? 2 : undefined}>
                  {description}
                </Text>
              </View>
              {active ? (
                <Ionicons name="checkmark-circle" size={23} color={blue} />
              ) : (
                <View style={p.radio} />
              )}
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <>
      <View style={{ gap: 8 }}>
        <Text style={s.label}>Project type</Text>
        {group(presets, false)}
      </View>
      {templates.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={s.label}>Saved templates</Text>
          {group(templates, true)}
        </View>
      )}
    </>
  );
}
export function Projects({
  jobs,
  open,
}: {
  jobs: Catalog["jobs"];
  open: (id: string) => void;
}) {
  return (
    <View style={p.list}>
      {jobs.map((j, i) => (
        <Pressable
          key={j.id}
          accessibilityRole="button"
          accessibilityLabel={j.name}
          onPress={() => open(j.id)}
          style={({ pressed }) => [
            p.line,
            i > 0 && p.divider,
            pressed && p.pressed,
          ]}
        >
          <Ionicons name="folder-outline" size={22} color={blue} />
          <Text style={[p.copy, p.name]}>{j.name}</Text>
          <Ionicons name="chevron-forward" size={18} color={muted} />
        </Pressable>
      ))}
    </View>
  );
}
export function LocalNote() {
  return (
    <View style={p.note}>
      <Ionicons name="lock-closed-outline" size={15} color={muted} />
      <Text style={p.detail}>
        Private · Saved only{" "}
        {Platform.OS === "web" ? "in this browser" : "on this device"}
      </Text>
    </View>
  );
}
export function Disclosure({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={p.toggle}
      >
        <Text style={[s.label, { color: blue, flexShrink: 1 }]}>{label}</Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={17}
          color={blue}
        />
      </Pressable>
      {open && children}
    </View>
  );
}
const p = StyleSheet.create({
  list: {
    borderWidth: 1,
    borderColor: "#D3DFEC",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#fff",
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: 15,
    paddingVertical: 12,
    gap: 13,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#D4E0EB",
  },
  selected: { backgroundColor: "#E7F1FF" },
  pressed: { backgroundColor: "#DCE9F9" },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontSize: 16, fontWeight: "600", color: "#163452" },
  detail: { fontSize: 13, lineHeight: 18, color: muted, flexShrink: 1 },
  radio: {
    width: 18,
    height: 18,
    marginHorizontal: 2.5,
    borderWidth: 1.5,
    borderColor: "#94A8BD",
    borderRadius: 9,
  },
  note: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  toggle: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    justifyContent: "space-between",
  },
});
