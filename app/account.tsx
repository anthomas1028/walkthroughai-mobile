import { palette } from "../constants/workspace";
import { WorkspaceScreen } from "../components/WorkspaceScreen";
import { useBackTo } from '../lib/back-navigation';
import Constants from 'expo-constants';
import { createPolishedStyles } from "../lib/polished-styles";
import { UI } from "../constants/design";
import { TestUpdates } from "../components/TestUpdates";
import { Alert } from "../lib/alerts";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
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
import { supabase } from "../lib/supabase";

type WorkspaceResponse = {
  success: boolean;
  workspace?: {
    id: string;
    name: string;
    role: string;
  };
  error?: string;
  message?: string;
};

type AccountDeletionResponse = {
  success: boolean;
  error?: string;
  message?: string;
};

type FeedbackAdminAccessResponse = {
  success: boolean;
  is_feedback_admin?: boolean;
  error?: string;
};

export default function AccountScreen() {
  const goBack = useBackTo('home');
  const { session, workspace, refreshWorkspace, signOut } = useAuth();

  const [workspaceName, setWorkspaceName] = useState(workspace?.name || "");
  const [emailAddress, setEmailAddress] = useState(
    session?.user.email || ""
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isCurrentPasswordVisible, setIsCurrentPasswordVisible] =
    useState(false);
  const [isNewPasswordVisible, setIsNewPasswordVisible] = useState(false);
  const [isConfirmPasswordVisible, setIsConfirmPasswordVisible] =
    useState(false);
  const [deletionPassword, setDeletionPassword] = useState("");
  const [deletionConfirmation, setDeletionConfirmation] = useState("");
  const [isDeletionPasswordVisible, setIsDeletionPasswordVisible] =
    useState(false);

  const [isSavingWorkspace, setIsSavingWorkspace] = useState(false);
  const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isFeedbackAdmin, setIsFeedbackAdmin] = useState(false);

  useEffect(() => {
    setWorkspaceName(workspace?.name || "");
  }, [workspace?.name]);

  useEffect(() => {
    setEmailAddress(session?.user.email || "");
  }, [session?.user.email]);

  useEffect(() => {
    let isMounted = true;

    async function loadFeedbackAdminAccess() {
      try {
        const response = await apiFetch(
          `${API_BASE_URL}/api/admin/feedback/access`
        );
        const responseText = await response.text();
        let data: FeedbackAdminAccessResponse;

        try {
          data = JSON.parse(responseText);
        } catch {
          data = { success: false };
        }

        if (isMounted) {
          setIsFeedbackAdmin(
            Boolean(
              response.ok &&
                data.success &&
                data.is_feedback_admin
            )
          );
        }
      } catch {
        if (isMounted) {
          setIsFeedbackAdmin(false);
        }
      }
    }

    loadFeedbackAdminAccess();

    return () => {
      isMounted = false;
    };
  }, [session?.user.email]);

  async function saveWorkspaceName() {
    const cleanedName = workspaceName.trim();

    if (!cleanedName) {
      Alert.alert("Name required", "Enter your name.");
      return;
    }

    if (cleanedName.length > 120) {
      Alert.alert(
        "Name too long",
        "Use 120 characters or fewer."
      );
      return;
    }

    setIsSavingWorkspace(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/api/me/workspace`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: cleanedName }),
      });

      const responseText = await response.text();
      let data: WorkspaceResponse;

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          "Walkthrough AI received an unexpected response. Please try again."
        );
      }

      if (!response.ok || !data.success || !data.workspace) {
        throw new Error(
          data.error || "Walkthrough AI couldn’t update the workspace."
        );
      }

      await refreshWorkspace();
      setWorkspaceName(data.workspace.name);

      Alert.alert(
        "Profile updated",
        `${data.workspace.name} is now displayed in your Fastenal profile.`
      );
    } catch (error) {
      Alert.alert(
        "Unable to update profile",
        error instanceof Error ? error.message : "Please try again."
      );
    } finally {
      setIsSavingWorkspace(false);
    }
  }

  async function requestEmailChange() {
    const cleanedEmail = emailAddress.trim().toLowerCase();
    const currentEmail = (session?.user.email || "").trim().toLowerCase();

    if (!cleanedEmail || !cleanedEmail.includes("@")) {
      Alert.alert("Valid email required", "Enter a valid email address.");
      return;
    }

    if (cleanedEmail === currentEmail) {
      Alert.alert(
        "Email unchanged",
        "Enter a different email address before requesting a change."
      );
      return;
    }

    setIsUpdatingEmail(true);

    try {
      const { error } = await supabase.auth.updateUser(
        { email: cleanedEmail },
        { emailRedirectTo: "walkthroughai://auth/callback" }
      );

      if (error) {
        throw error;
      }

      Alert.alert(
        "Check your email",
        "Follow the confirmation instructions sent by WalkthroughAI. Your sign-in email will not change until the required confirmations are completed."
      );
    } catch (error) {
      Alert.alert(
        "Unable to change email",
        error instanceof Error ? error.message : "Please try again."
      );
    } finally {
      setIsUpdatingEmail(false);
    }
  }

  async function changePassword() {
    const email = session?.user.email || "";

    if (!email) {
      Alert.alert("Account unavailable", "Your sign-in email could not be loaded.");
      return;
    }

    if (!currentPassword) {
      Alert.alert(
        "Current password required",
        "Enter your current password before choosing a new one."
      );
      return;
    }

    if (newPassword.length < 8) {
      Alert.alert(
        "Password too short",
        "Your new password must contain at least 8 characters."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert(
        "Passwords do not match",
        "Re-enter the same new password in both fields."
      );
      return;
    }

    if (currentPassword === newPassword) {
      Alert.alert(
        "Choose a new password",
        "Your new password must be different from your current password."
      );
      return;
    }

    setIsUpdatingPassword(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      });

      if (signInError) {
        throw new Error("Your current password is incorrect.");
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        throw updateError;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      Alert.alert(
        "Password updated",
        "Your new password is active."
      );
    } catch (error) {
      Alert.alert(
        "Unable to change password",
        error instanceof Error ? error.message : "Please try again."
      );
    } finally {
      setIsUpdatingPassword(false);
    }
  }

  function confirmSignOut() {
    Alert.alert(
      "Sign out?",
      "You can sign back in to this workspace at any time.",
      [
        { text: "Stay Signed In", style: "cancel" },
        {
          text: "Sign Out",
          style: "destructive",
          onPress: () => {
            signOut().catch((error) => {
              Alert.alert(
                "Unable to sign out",
                error instanceof Error ? error.message : "Please try again."
              );
            });
          },
        },
      ]
    );
  }

  async function prepareAccountDeletion() {
    const email = session?.user.email || "";

    if (!email) {
      Alert.alert("Account unavailable", "Your sign-in email could not be loaded.");
      return;
    }

    if (!deletionPassword) {
      Alert.alert(
        "Current password required",
        "Enter your current password before deleting your account."
      );
      return;
    }

    if (deletionConfirmation.trim() !== "DELETE") {
      Alert.alert(
        "Type DELETE to continue",
        "Enter DELETE exactly as shown before deleting your account."
      );
      return;
    }

    setIsDeletingAccount(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password: deletionPassword,
      });

      if (signInError) {
        throw new Error("Your current password is incorrect.");
      }

      setIsDeletingAccount(false);

      Alert.alert(
        "Permanently delete account?",
        "This cannot be undone. Your workspace, customers, walkthrough history, inventory results, reports, and sign-in will be permanently deleted.",
        [
          { text: "Keep Account", style: "cancel" },
          {
            text: "Delete Forever",
            style: "destructive",
            onPress: () => {
              deleteAccount().catch((error) => {
                Alert.alert(
                  "Unable to delete account",
                  error instanceof Error ? error.message : "Please try again."
                );
                setIsDeletingAccount(false);
              });
            },
          },
        ]
      );
    } catch (error) {
      Alert.alert(
        "Unable to verify password",
        error instanceof Error ? error.message : "Please try again."
      );
      setIsDeletingAccount(false);
    }
  }

  async function deleteAccount() {
    setIsDeletingAccount(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/api/me/account`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });

      const responseText = await response.text();
      let data: AccountDeletionResponse;

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          "Walkthrough AI received an unexpected response. Please try again."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || data.message || "Walkthrough AI couldn’t delete the account."
        );
      }

      const { error: signOutError } = await supabase.auth.signOut({
        scope: "local",
      });

      if (signOutError) {
        throw signOutError;
      }

      setDeletionPassword("");
      setDeletionConfirmation("");
      router.replace("/");
    } finally {
      setIsDeletingAccount(false);
    }
  }

  return (
    <WorkspaceScreen section="account" style={styles.safeArea}>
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
              <Text style={styles.title}>Account</Text>
              <Text style={styles.subtitle}>
                Manage your workspace and sign-in security.
              </Text>
            </View>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
          <TestUpdates />
            <View style={styles.card}>
              <Text style={styles.cardLabel}>FASTENAL PROFILE</Text>
              <Text style={styles.cardTitle}>Name</Text>
              <Text style={styles.cardDescription}>
                This name appears throughout WalkthroughAI and on walkthrough
                reports.
              </Text>

              <View><Text style={{ color: palette.muted, fontSize: 13, fontWeight: "600", marginBottom: 6 }}>Your name</Text><TextInput accessibilityLabel="Your name"
                autoCapitalize="words"
                maxLength={120}
                onChangeText={setWorkspaceName}
                placeholder="Your name"
                placeholderTextColor={palette.faint}
                style={styles.input}
                value={workspaceName}
              /></View>

              <Pressable
                accessibilityRole="button"
                disabled={isSavingWorkspace}
                onPress={saveWorkspaceName}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.buttonPressed,
                  isSavingWorkspace && styles.buttonDisabled,
                ]}
              >
                {isSavingWorkspace ? (
                  <ActivityIndicator color={palette.paper} />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    Save Name
                  </Text>
                )}
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardLabel}>SIGN-IN EMAIL</Text>
              <Text style={styles.currentValue}>
                Current: {session?.user.email || "Unavailable"}
              </Text>
              <Text style={styles.cardDescription}>
                Changing this email requires confirmation before the new address
                can be used to sign in.
              </Text>

              <View><Text style={{ color: palette.muted, fontSize: 13, fontWeight: "600", marginBottom: 6 }}>New email address</Text><TextInput accessibilityLabel="New email address"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                onChangeText={setEmailAddress}
                placeholder="New email address"
                placeholderTextColor={palette.faint}
                style={styles.input}
                value={emailAddress}
              /></View>

              <Pressable
                accessibilityRole="button"
                disabled={isUpdatingEmail}
                onPress={requestEmailChange}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.buttonPressed,
                  isUpdatingEmail && styles.buttonDisabled,
                ]}
              >
                {isUpdatingEmail ? (
                  <ActivityIndicator color={palette.link} />
                ) : (
                  <Text style={styles.secondaryButtonText}>
                    Request Email Change
                  </Text>
                )}
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardLabel}>PASSWORD</Text>
              <Text style={styles.cardTitle}>Change password</Text>
              <Text style={styles.cardDescription}>
                Confirm your current password before setting a new one.
              </Text>

              <PasswordInput
                isVisible={isCurrentPasswordVisible}
                onChangeText={setCurrentPassword}
                onToggleVisibility={() =>
                  setIsCurrentPasswordVisible((current) => !current)
                }
                placeholder="Current password"
                textContentType="password"
                value={currentPassword}
              />

              <PasswordInput
                isVisible={isNewPasswordVisible}
                onChangeText={setNewPassword}
                onToggleVisibility={() =>
                  setIsNewPasswordVisible((current) => !current)
                }
                placeholder="New password"
                textContentType="newPassword"
                value={newPassword}
              />

              <PasswordInput
                isVisible={isConfirmPasswordVisible}
                onChangeText={setConfirmPassword}
                onToggleVisibility={() =>
                  setIsConfirmPasswordVisible((current) => !current)
                }
                placeholder="Confirm new password"
                textContentType="newPassword"
                value={confirmPassword}
              />

              <Pressable
                accessibilityRole="button"
                disabled={isUpdatingPassword}
                onPress={changePassword}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.buttonPressed,
                  isUpdatingPassword && styles.buttonDisabled,
                ]}
              >
                {isUpdatingPassword ? (
                  <ActivityIndicator color={palette.link} />
                ) : (
                  <Text style={styles.secondaryButtonText}>
                    Update Password
                  </Text>
                )}
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardLabel}>SESSION</Text>
              <Text style={styles.cardDescription}>
                Sign out of WalkthroughAI on this device.
              </Text>

              <Pressable
                accessibilityRole="button"
                onPress={confirmSignOut}
                style={({ pressed }) => [
                  styles.signOutButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text style={styles.signOutButtonText}>Sign Out</Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardLabel}>HELP & FEEDBACK</Text>
              <Text style={styles.cardTitle}>How can we help?</Text>
              <Text style={styles.cardDescription}>
                Report a bug, suggest an improvement, or ask for help.
              </Text>

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/help-feedback")}
                style={({ pressed }) => [
                  styles.feedbackButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Ionicons
                  color={palette.paper}
                  name="chatbubble-ellipses-outline"
                  size={20}
                />
                <Text style={styles.feedbackButtonText}>Open Help & Feedback</Text>
              </Pressable>

              {isFeedbackAdmin ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/feedback-inbox")}
                  style={({ pressed }) => [
                    styles.inboxButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Ionicons
                    color={palette.link}
                    name="mail-unread-outline"
                    size={20}
                  />
                  <Text style={styles.inboxButtonText}>
                    Open Feedback Inbox
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={[styles.card, styles.dangerCard]}>
              <Text style={styles.dangerLabel}>DANGER ZONE</Text>
              <Text style={styles.cardTitle}>Permanently delete account</Text>
              <Text style={styles.dangerDescription}>
                This permanently removes your workspace, customers, walkthrough
                history, inventory results, reports, and sign-in. This action
                cannot be undone.
              </Text>

              <PasswordInput
                isVisible={isDeletionPasswordVisible}
                onChangeText={setDeletionPassword}
                onToggleVisibility={() =>
                  setIsDeletionPasswordVisible((current) => !current)
                }
                placeholder="Current password"
                textContentType="password"
                value={deletionPassword}
              />

              <View><Text style={{ color: palette.muted, fontSize: 13, fontWeight: "600", marginBottom: 6 }}>Type DELETE</Text><TextInput accessibilityLabel="Type DELETE"
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!isDeletingAccount}
                onChangeText={setDeletionConfirmation}
                placeholder="Type DELETE"
                placeholderTextColor={palette.faint}
                style={[styles.input, styles.dangerInput]}
                value={deletionConfirmation}
              /></View>

              <Pressable
                accessibilityRole="button"
                disabled={isDeletingAccount}
                onPress={prepareAccountDeletion}
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.buttonPressed,
                  isDeletingAccount && styles.buttonDisabled,
                ]}
              >
                {isDeletingAccount ? (
                  <ActivityIndicator color={palette.paper} />
                ) : (
                  <Text style={styles.deleteButtonText}>Delete My Account</Text>
                )}
              </Pressable>
            </View>

            <Text style={styles.versionText}>Version {Constants.expoConfig?.version || '2.0.1'}</Text>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </WorkspaceScreen>
  );
}

type PasswordInputProps = {
  isVisible: boolean;
  onChangeText: (value: string) => void;
  onToggleVisibility: () => void;
  placeholder: string;
  textContentType: "password" | "newPassword";
  value: string;
};

function PasswordInput({
  isVisible,
  onChangeText,
  onToggleVisibility,
  placeholder,
  textContentType,
  value,
}: PasswordInputProps) {
  return (
    <View><Text style={{color:palette.muted,fontSize:14,fontWeight:"600",marginBottom:6}}>{placeholder}</Text><View style={styles.passwordInputRow}>
      <TextInput accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.faint}
        secureTextEntry={!isVisible}
        style={styles.passwordInput}
        textContentType={textContentType}
        value={value}
      />
      <Pressable
        accessibilityLabel={isVisible ? `Hide ${placeholder}` : `Show ${placeholder}`}
        accessibilityRole="button"
        hitSlop={8}
        onPress={onToggleVisibility}
        style={({ pressed }) => [
          styles.passwordVisibilityButton,
          pressed && styles.buttonPressed,
        ]}
      >
        <Ionicons
          color={palette.muted}
          name={isVisible ? "eye-off-outline" : "eye-outline"}
          size={21}
        />
      </Pressable>
    </View></View>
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
    paddingBottom: 28,
  },

  card: {
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    padding: UI.cardPadding,
    marginBottom: 14,
  },

  dangerCard: {
    borderColor: palette.dangerLine,
    backgroundColor: palette.dangerBg,
  },

  cardLabel: {
    color: palette.link,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 8,
  },

  dangerLabel: {
    color: palette.danger,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 8,
  },

  cardTitle: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 6,
  },

  currentValue: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 7,
  },

  cardDescription: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 13,
  },

  dangerDescription: {
    color: palette.danger,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 13,
  },

  input: { minWidth: 0,
    minHeight: 49,
    borderRadius: 13,
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.field,
    color: palette.ink,
    fontSize: 15,
    paddingHorizontal: 14,
    marginBottom: 11,
  },

  dangerInput: {minHeight: 44,
    borderColor: palette.field,
  },

  passwordInputRow: {
    alignItems: "center",
    backgroundColor: palette.paper,
    borderColor: palette.field,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    minHeight: 49,
    marginBottom: 11,
  },

  passwordInput: {
    minWidth: 0,
    color: palette.ink,
    flex: 1,
    fontSize: 15,
    minHeight: 47,
    paddingLeft: 14,
    paddingRight: 8,
  },

  passwordVisibilityButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 47,
    paddingHorizontal: 14,
  },

  primaryButton: {
    minHeight: UI.controlHeight,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
    alignItems: "center",
    justifyContent: "center",
  },

  primaryButtonText: {
    color: palette.paper,
    fontSize: 15,
    fontWeight: "800",
  },

  secondaryButton: {
    minHeight: UI.controlHeight,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.tint,
    borderWidth: 1,
    borderColor: palette.blue,
    alignItems: "center",
    justifyContent: "center",
  },

  secondaryButtonText: {
    color: palette.link,
    fontSize: 15,
    fontWeight: "800",
  },

  feedbackButton: {
    minHeight: UI.controlHeight,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  feedbackButtonText: {
    color: palette.paper,
    fontSize: 15,
    fontWeight: "800",
  },

  inboxButton: {
    minHeight: UI.controlHeight,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.tint,
    borderWidth: 1,
    borderColor: palette.blue,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 10,
  },

  inboxButtonText: {
    color: palette.link,
    fontSize: 15,
    fontWeight: "800",
  },

  signOutButton: {
    minHeight: UI.controlHeight,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.dangerBg,
    alignItems: "center",
    justifyContent: "center",
  },

  signOutButtonText: {
    color: palette.danger,
    fontSize: 15,
    fontWeight: "800",
  },

  deleteButton: {
    minHeight: UI.controlHeight,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.danger,
    borderWidth: 1,
    borderColor: palette.dangerLine,
    alignItems: "center",
    justifyContent: "center",
  },

  deleteButtonText: {
    color: palette.paper,
    fontSize: 15,
    fontWeight: "800",
  },

  versionText: {
    color: palette.muted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 2,
  },

  buttonPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },

  buttonDisabled: {
    opacity: 0.45,
  },
});
