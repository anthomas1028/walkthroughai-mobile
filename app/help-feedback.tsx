import { palette } from "../constants/workspace";
import { WorkspaceScreen } from "../components/WorkspaceScreen";
import { useBackTo } from '../lib/back-navigation';
import Constants from 'expo-constants';
import { createPolishedStyles } from "../lib/polished-styles";
import { UI } from "../constants/design";
import { Alert } from "../lib/alerts";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,

  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAuth } from "../contexts/AuthContext";
import { API_BASE_URL, apiFetch } from "../lib/api";

type FeedbackType = "bug" | "suggestion" | "help";

type FeedbackOption = {
  id: FeedbackType;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const feedbackOptions: FeedbackOption[] = [
  {
    id: "bug",
    title: "Report a Bug",
    description: "Tell us what went wrong and what you expected.",
    icon: "bug-outline",
  },
  {
    id: "suggestion",
    title: "Suggest an Improvement",
    description: "Share an idea that would make WalkthroughAI better.",
    icon: "bulb-outline",
  },
  {
    id: "help",
    title: "Ask for Help",
    description: "Get help with your account or a walkthrough.",
    icon: "help-circle-outline",
  },
];

export default function HelpFeedbackScreen() {
  const goBack = useBackTo('account');
  const { session, workspace } = useAuth();
  const [feedbackType, setFeedbackType] = useState<FeedbackType>("bug");
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);

  const selectedOption = useMemo(
    () => feedbackOptions.find((option) => option.id === feedbackType),
    [feedbackType]
  );

  async function sendFeedback() {
    const cleanedMessage = message.trim();

    if (!cleanedMessage) {
      Alert.alert(
        "Message required",
        "Tell us what happened, what you need help with, or what you would like improved."
      );
      return;
    }

    setIsSending(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/api/feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type: feedbackType,
          message: cleanedMessage,
          app_version: "2.0.0",
          platform: Platform.OS,
        }),
      });

      const responseText = await response.text();
      let data: {
        success: boolean;
        message?: string;
        error?: string;
        feedback_id?: number;
        delivery_status?: "emailed" | "email_failed";
      };

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          "WalkthroughAI received an unexpected response. Please try again."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "WalkthroughAI could not send your feedback."
        );
      }

      setMessage("");

      const wasEmailed = data.delivery_status === "emailed";

      Alert.alert(
        wasEmailed ? "Feedback sent" : "Feedback saved",
        wasEmailed
          ? "Thank you. Your message was saved and sent to WalkthroughAI support."
          : "Thank you. Your message was safely saved. Email delivery is delayed, but your feedback was not lost.",
        [
          {
            text: "Done",
            onPress: () => goBack(),
          },
        ]
      );
    } catch (error) {
      Alert.alert(
        "Unable to send feedback",
        error instanceof Error ? error.message : "Please try again."
      );
    } finally {
      setIsSending(false);
    }
  }

  return (
    <WorkspaceScreen section="help" style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboardView}
      >
        <View style={styles.container}>
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              onPress={() => goBack()}
              style={({ pressed }) => [
                styles.backButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Ionicons name="chevron-back" size={24} color={palette.link} />
            </Pressable>

            <View style={styles.headerText}>
              <Text style={styles.title}>Help & Feedback</Text>
              <Text style={styles.subtitle}>
                Report a problem, share an idea, or ask for help.
              </Text>
            </View>
          </View>

          <ScrollView
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={styles.scrollContent}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionLabel}>WHAT DO YOU NEED?</Text>

            {feedbackOptions.map((option) => {
              const isSelected = feedbackType === option.id;

              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  key={option.id}
                  onPress={() => setFeedbackType(option.id)}
                  style={({ pressed }) => [
                    styles.optionCard,
                    isSelected && styles.optionCardSelected,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <View
                    style={[
                      styles.optionIcon,
                      isSelected && styles.optionIconSelected,
                    ]}
                  >
                    <Ionicons
                      color={isSelected ? palette.paper : palette.link}
                      name={option.icon}
                      size={22}
                    />
                  </View>

                  <View style={styles.optionTextArea}>
                    <Text style={styles.optionTitle}>{option.title}</Text>
                    <Text style={styles.optionDescription}>
                      {option.description}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.radioOuter,
                      isSelected && styles.radioOuterSelected,
                    ]}
                  >
                    {isSelected ? <View style={styles.radioInner} /> : null}
                  </View>
                </Pressable>
              );
            })}

            <View style={styles.messageCard}>
              <Text style={styles.cardLabel}>YOUR MESSAGE</Text>
              <Text style={styles.cardTitle}>
                {selectedOption?.title || "Feedback"}
              </Text>
              <Text style={styles.cardDescription}>
                Include what you were doing, what happened, and what you expected.
              </Text>

              <TextInput
                multiline
                onChangeText={setMessage}
                placeholder="Type your message here..."
                placeholderTextColor={palette.faint}
                scrollEnabled
                style={styles.messageInput}
                textAlignVertical="top"
                value={message}
              />

              <Pressable
                accessibilityRole="button"
                disabled={isSending}
                onPress={sendFeedback}
                style={({ pressed }) => [
                  styles.sendButton,
                  pressed && styles.buttonPressed,
                  isSending && styles.buttonDisabled,
                ]}
              >
                {isSending ? (
                  <ActivityIndicator color={palette.paper} />
                ) : (
                  <>
                    <Ionicons color={palette.paper} name="send-outline" size={20} />
                    <Text style={styles.sendButtonText}>Send Feedback</Text>
                  </>
                )}
              </Pressable>

              <Text style={styles.emailNote}>
                Your message is saved first, then emailed to WalkthroughAI support.
              </Text>
            </View>

            <View style={styles.detailsCard}>
              <Ionicons
                color={palette.link}
                name="information-circle-outline"
                size={21}
              />
              <Text style={styles.detailsText}>
                Your account, workspace, app version, and device platform will be
                added automatically so we can help faster.
              </Text>
            </View>

            <Text style={styles.versionText}>Version {Constants.expoConfig?.version || '2.0.1'}</Text>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </WorkspaceScreen>
  );
}

const styles = createPolishedStyles({
  safeArea: {
    flex: 1,
    backgroundColor: palette.canvas,
  },

  keyboardView: {
    flex: 1,
  },

  container: {
    flex: 1,
    paddingHorizontal: UI.screenPadding,
    paddingTop: 14,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },

  backButton: {
    width: UI.navigationSize,
    minHeight: 48,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.tint,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 13,
  },

  backButtonText: {
    color: palette.link,
    fontSize: 16,
    lineHeight: 36,
    fontWeight: "400",
    marginTop: -3,
  },

  headerText: {minWidth: 0,
    flex: 1,
  },

  title: {flexShrink: 1,
    color: palette.ink,
    fontSize: UI.pageTitle,
    fontWeight: "800",
    letterSpacing: -0.4,
  },

  subtitle: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },

  scrollContent: {
    paddingBottom: 36,
  },

  sectionLabel: {
    color: palette.link,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 10,
  },

  optionCard: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    padding: UI.cardPadding,
    marginBottom: 10,
  },

  optionCardSelected: {
    backgroundColor: palette.tint,
    borderColor: palette.blue,
  },

  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: palette.tint,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  optionIconSelected: {
    backgroundColor: palette.blue,
  },

  optionTextArea: {
    flex: 1,
    paddingRight: 10,
  },

  optionTitle: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: "800",
  },

  optionDescription: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },

  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: palette.blue,
    alignItems: "center",
    justifyContent: "center",
  },

  radioOuterSelected: {
    borderColor: palette.blue,
  },

  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: palette.blue,
  },

  messageCard: {
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    padding: UI.cardPadding,
    marginTop: 8,
  },

  cardLabel: {
    color: palette.link,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 8,
  },

  cardTitle: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 6,
  },

  cardDescription: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 13,
  },

  messageInput: {
    minHeight: 150,
    borderRadius: 14,
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.field,
    color: palette.ink,
    fontSize: 15,
    lineHeight: 21,
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 13,
  },

  sendButton: {
    minHeight: UI.controlHeight,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 13,
    gap: 8,
  },

  sendButtonText: {
    color: palette.paper,
    fontSize: 15,
    fontWeight: "900",
  },

  emailNote: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 10,
  },

  detailsCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    padding: UI.cardPadding,
    marginTop: 14,
  },

  detailsText: {
    color: palette.muted,
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    marginLeft: 9,
  },

  versionText: {
    color: palette.muted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 16,
  },

  buttonDisabled: {
    opacity: 0.5,
  },

  buttonPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
});
