import { StatusBar } from "expo-status-bar";
import { palette } from "../constants/workspace";
import { useLocalSearchParams } from "expo-router";
import { createPolishedStyles } from "../lib/polished-styles";
import { UI } from "../constants/design";
import { Alert } from "../lib/alerts";
import { Ionicons } from "@expo/vector-icons";
import * as ExpoLinking from "expo-linking";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../lib/supabase";

export default function SignInScreen() {
  const [notice, setNotice] = useState("");
  function notify(title: string, message: string) {
    setNotice(`${title}: ${message}`);
    if (Platform.OS !== "web") Alert.alert(title, message);
  }
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const source = useLocalSearchParams<{
    walkthroughId?: string;
    itemId?: string;
  }>();
  async function requestPasswordReset() {
    if (!email.trim()) {
      notify("Email required", "Enter your email address first.");
      return;
    }
    setIsSubmitting(true);
    try {
      const target = new URL("https://walkthroughai.app/reset-password");
      if (
        /^[1-9]\d*$/.test(source.walkthroughId || "") &&
        /^[1-9]\d*$/.test(source.itemId || "")
      ) {
        target.searchParams.set("walkthroughId", source.walkthroughId!);
        target.searchParams.set("itemId", source.itemId!);
      }
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: target.toString() },
      );
      if (error) throw error;
      notify(
        "Check your email",
        "If your account exists, you will receive a password reset link.",
      );
    } catch (error) {
      notify(
        "Password reset unavailable",
        error instanceof Error ? error.message : "Try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submit() {
    setNotice("");
    const cleanedEmail = email.trim().toLowerCase();
    const cleanedWorkspaceName = workspaceName.trim();

    if (!cleanedEmail || !password) {
      notify("Information required", "Enter your email and password.");
      return;
    }

    if (isCreatingAccount && password.length < 8) {
      notify("Password too short", "Use at least 8 characters.");
      return;
    }

    if (isCreatingAccount && !cleanedWorkspaceName) {
      notify(
        "Workspace name required",
        "Enter your company or team name. You can change it later.",
      );
      return;
    }

    setIsSubmitting(true);

    try {
      if (isCreatingAccount) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanedEmail,
          password,
          options: {
            data: {
              workspace_name: cleanedWorkspaceName,
            },
            emailRedirectTo: ExpoLinking.createURL("/"),
          },
        });

        if (error) {
          throw error;
        }

        if (!data.session) {
          notify(
            "Check your email",
            "Open the confirmation email from Walkthrough AI, then return here and sign in.",
          );
          setIsCreatingAccount(false);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanedEmail,
          password,
        });

        if (error) {
          throw error;
        }
      }
    } catch (error) {
      notify(
        isCreatingAccount ? "Unable to create account" : "Unable to sign in",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardDismissMode={
            Platform.OS === "ios" ? "interactive" : "on-drag"
          }
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brand}>
            <Image
              source={require("../assets/images/icon.png")}
              style={styles.logo}
            />

            <Text style={[styles.title, { color: palette.paper }]}>
              Walkthrough AI
            </Text>
          </View>
          <View
            style={[
              styles.card,
              { borderTopLeftRadius: 0, borderTopRightRadius: 0, padding: 22 },
            ]}
          >
            <Text style={styles.subtitle}>
              {isCreatingAccount
                ? "Create an account to begin your first walkthrough."
                : "Sign in to begin a walkthrough or review previous walkthroughs."}
            </Text>
            {notice ? (
              <Text
                accessibilityRole="alert"
                style={{ color: palette.link, marginBottom: 12 }}
              >
                {notice}
              </Text>
            ) : null}
            {isCreatingAccount ? (
              <View>
                <Text
                  style={{
                    color: palette.muted,
                    fontSize: 13,
                    fontWeight: "600",
                    marginBottom: 6,
                  }}
                >
                  Company or workspace name
                </Text>
                <TextInput
                  accessibilityLabel="Company or workspace name"
                  autoCapitalize="words"
                  onChangeText={setWorkspaceName}
                  placeholder="Company or workspace name"
                  placeholderTextColor={palette.faint}
                  style={styles.input}
                  value={workspaceName}
                />
              </View>
            ) : null}

            <View>
              <Text
                style={{
                  color: palette.muted,
                  fontSize: 13,
                  fontWeight: "600",
                  marginBottom: 6,
                }}
              >
                Email address
              </Text>
              <TextInput
                accessibilityLabel="Email address"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="Email address"
                placeholderTextColor={palette.faint}
                style={styles.input}
                value={email}
              />
            </View>

            <View style={styles.passwordInputRow}>
              <TextInput
                accessibilityLabel="Password"
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setPassword}
                onSubmitEditing={submit}
                placeholder="Password"
                placeholderTextColor={palette.faint}
                secureTextEntry={!isPasswordVisible}
                style={styles.passwordInput}
                value={password}
              />
              <Pressable
                accessibilityLabel={
                  isPasswordVisible ? "Hide password" : "Show password"
                }
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => setIsPasswordVisible((current) => !current)}
                style={({ pressed }) => [
                  styles.passwordVisibilityButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  color={palette.muted}
                  name={isPasswordVisible ? "eye-off-outline" : "eye-outline"}
                  size={22}
                />
              </Pressable>
            </View>

            {!isCreatingAccount && (
              <Pressable
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={() => void requestPasswordReset()}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={{ color: palette.link }}>Forgot password?</Text>
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={submit}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.pressed,
                isSubmitting && styles.disabled,
              ]}
            >
              {isSubmitting ? (
                <ActivityIndicator color={palette.paper} />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {isCreatingAccount ? "Create Workspace" : "Sign In"}
                </Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => setIsCreatingAccount((current) => !current)}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>
                {isCreatingAccount
                  ? "Already have an account? Sign in"
                  : "New here? Create an account"}
              </Text>
            </Pressable>
          </View>

          <View style={styles.differenceSection}>
            <Text style={styles.differenceTitle}>Capture. Review. Report.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = createPolishedStyles({
  safeArea: { flex: 1, backgroundColor: palette.canvas },
  flex: { flex: 1 },
  content: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 18,
  },
  brand: {
    backgroundColor: palette.navy,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignSelf: "center",
  },
  title: {
    flexShrink: 1,
    color: palette.paper,
    fontSize: 26,
    fontWeight: "900",
    textAlign: "center",
  },
  subtitle: {
    color: palette.muted,
    fontSize: 16,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 8,
  },
  card: {
    backgroundColor: palette.paper,
    borderColor: palette.line,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    padding: UI.cardPadding,
    gap: 10,
  },
  input: {
    minWidth: 0,
    backgroundColor: palette.paper,
    borderColor: palette.field,
    borderRadius: 14,
    borderWidth: 1,
    color: palette.ink,
    fontSize: 17,
    minHeight: 50,
    paddingHorizontal: 16,
  },
  passwordInputRow: {
    alignItems: "center",
    backgroundColor: palette.paper,
    borderColor: palette.field,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    minHeight: 50,
  },
  passwordInput: {
    minWidth: 0,
    color: palette.ink,
    flex: 1,
    fontSize: 17,
    minHeight: 48,
    paddingLeft: 16,
    paddingRight: 8,
  },
  passwordVisibilityButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 14,
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: palette.blue,
    borderRadius: UI.cardRadius,
    justifyContent: "center",
    minHeight: UI.controlHeight,
    marginTop: 2,
  },
  primaryButtonText: { color: palette.paper, fontSize: 16, fontWeight: "800" },
  secondaryButton: {
    minHeight: 44,
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  secondaryButtonText: {
    color: palette.link,
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  differenceSection: {
    marginTop: 16,
    paddingHorizontal: 12,
  },
  differenceTitle: {
    color: palette.link,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.4,
    textAlign: "center",
  },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.55 },
});
