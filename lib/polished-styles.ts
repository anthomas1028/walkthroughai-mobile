import { panel, palette } from "../constants/workspace";
import {
  StyleSheet,
  type ViewStyle,
  type TextStyle,
  type ImageStyle,
} from "react-native";
type Styles = Record<string, ViewStyle | TextStyle | ImageStyle>;
// Shared readable text, touch targets and bounded content across device sizes.
export function createPolishedStyles<T extends Styles>(styles: T): T {
  for (const [name, value] of Object.entries(styles)) {
    const s = value as ViewStyle & TextStyle;
    if (/^(safeArea|safe|screen)$/.test(name))
      s.backgroundColor = palette.canvas;
    if (
      /^(card|formCard|managementCard|customerCard|locationCard|metricCard|summaryCard|searchCard|feedbackCard|optionCard|messageCard|historyCard|areaCard|last|statPanel|listCard|walkCard|inventoryHero|recordCard|uniquePartCard|reviewCard|partDetailCard|reviewEditCard|navigationCard|reportHero|metricRow|metricSummary|statCard|summary|item|processingCard|reviewProgressCard|resultCard|finalizeCard|uploadCard|emptyCard|reviewDetailHero|modalIntroCard)$/.test(
        name,
      )
    ) {
      Object.assign(s, panel);
    }
    if (/^(title|headerTitle)$/.test(name)) {
      s.color = palette.ink;
      s.fontSize = Math.max(Number(s.fontSize) || 0, 23);
      s.lineHeight = Math.max(Number(s.lineHeight) || 0, s.fontSize + 6);
      s.letterSpacing = -0.5;
      s.fontWeight = "800";
    }
    if (/^(back|backButton)$/.test(name)) {
      s.backgroundColor = palette.paper;
      s.borderWidth = 1;
      s.borderColor = palette.line;
      s.borderRadius = 11;
    }
    if (
      /^(input|searchInput|editInput|messageInput|nameInput|areaInput|passwordInputRow|reviewFieldInput)$/.test(
        name,
      ) &&
      s.backgroundColor
    ) {
      s.borderColor = palette.field;
      s.borderWidth = 1;
      s.borderRadius = 10;
    }
    if (name === "footer") {
      s.borderTopWidth = 1;
      s.borderTopColor = palette.line;
    }
    if (name === "container" && s.flex === 1) {
      s.width = "100%";
      s.maxWidth = s.maxWidth || 1160;
      s.alignSelf = "center";
      s.minWidth = 0;
    }
    if (
      /^(headerText|headerInfo|reportHeroText|listText|itemText|cardText)$/.test(
        name,
      )
    )
      s.minWidth = 0;
    if (s.color && /Text$|Title$|Label$|Value$|^title$|^subtitle$/.test(name))
      s.flexShrink = 1;
    if (
      /^(back|close|modalCloseButton|modalApplyButton|modalCancelButton|viewerCloseButton|inventoryFilterButton|uniquePartPhotoButton)$/.test(
        name,
      )
    )
      s.minHeight = Math.max(Number(s.minHeight) || 0, 44);
    if (
      /^(primaryButton|secondaryButton|saveButton|submitButton|backButton)$/.test(
        name,
      )
    ) {
      s.minHeight = Math.max((s.minHeight as number) || 0, 44);
      s.borderRadius = 12;
    }
  }
  return StyleSheet.create(styles) as T;
}
