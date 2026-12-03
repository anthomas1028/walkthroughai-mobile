import { palette } from "../constants/workspace";
import { WorkspaceScreen } from "../components/WorkspaceScreen";
import { PrivateReviews } from '../components/PrivateReviews';
import { useBackTo } from '../lib/back-navigation';
import { createPolishedStyles } from "../lib/polished-styles";
import { UI } from "../constants/design";
import { Ionicons } from "@expo/vector-icons";
import { Alert } from "../lib/alerts";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,

  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { API_BASE_URL, apiFetch } from "../lib/api";


type WalkthroughSummary = {
  id: number;
  customer_id: number;
  customer_name: string;
  status: string;
  item_count: number;
  photo_count: number;
  workbook_file: string | null;
  download_url: string | null;
  email_requested: boolean;
  email_sent: boolean;
  recipient_email: string | null;
  email_id: string | null;
  email_error: string | null;
  started_at: string | null;
  completed_at: string;
  created_at: string;
  updated_at: string;
  is_archived: boolean;
};

type HistoryResponse = {
  success: boolean;
  walkthroughs?: WalkthroughSummary[];
  walkthrough_count?: number;
  error?: string;
};

function parseBackendDate(value: string): Date {
  const cleanedValue = value.trim();

  const hasTimezone =
    /(?:Z|[+-]\\d{2}:?\\d{2})$/i.test(cleanedValue);

  return new Date(
    hasTimezone ? cleanedValue : `${cleanedValue}Z`
  );
}

function formatDate(value: string): string {
  const parsedDate = parseBackendDate(value);

  if (Number.isNaN(parsedDate.getTime())) {
    return value;
  }

  return parsedDate.toLocaleString(undefined, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function isDiscardedWalkthrough(
  walkthrough: WalkthroughSummary
): boolean {
  const normalizedStatus = String(
    walkthrough.status || ""
  )
    .trim()
    .toLowerCase();

  return [
    "cancelled",
    "canceled",
    "discarded",
  ].includes(normalizedStatus);
}

export default function HistoryScreen() {
  const goBack = useBackTo('customer');
  const params = useLocalSearchParams<{
    customerId?: string;
    customerName?: string;
  }>();

  const customerId = Number(params.customerId || 0);
  const customerName =
    typeof params.customerName === "string"
      ? params.customerName
      : "Customer";

  const [walkthroughs, setWalkthroughs] = useState<
    WalkthroughSummary[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [updatingWalkthroughId, setUpdatingWalkthroughId] =
    useState<number | null>(null);
  const [deletingWalkthroughId, setDeletingWalkthroughId] =
    useState<number | null>(null);
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  const loadHistory = useCallback(
    async (showLoadingIndicator: boolean = true) => {
      if (!customerId) {
        Alert.alert(
          "Customer unavailable",
          "The selected customer could not be identified."
        );
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (showLoadingIndicator) {
        setIsLoading(true);
      }

      try {
        const response = await apiFetch(
          `${API_BASE_URL}/api/customers/${customerId}/walkthroughs?${showArchived ? "include_archived=true&archived_only=true" : "include_archived=false"}`
        );

        const responseText = await response.text();

        let data: HistoryResponse;

        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error(
            "Walkthrough AI received an unexpected response. Please try again."
          );
        }

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || "Walkthrough AI couldn’t load the walkthrough history. Please try again."
          );
        }

        setWalkthroughs(
          (data.walkthroughs || []).filter(
            (walkthrough) =>
              !isDiscardedWalkthrough(walkthrough)
          )
        );
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Walkthrough AI couldn’t load the walkthrough history. Please try again.";

        Alert.alert(
          "Unable to load history",
          `${message}\n\nCheck your internet connection and try again.`
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [customerId, showArchived]
  );

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function updateArchiveStatus(
    walkthrough: WalkthroughSummary
  ) {
    setUpdatingWalkthroughId(walkthrough.id);

    try {
      const response = await apiFetch(
        `${API_BASE_URL}/api/walkthroughs/${walkthrough.id}/archive`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            is_archived: !walkthrough.is_archived,
          }),
        }
      );

      const responseText = await response.text();

      let data: {
        success: boolean;
        error?: string;
      };

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          "Walkthrough AI received an unexpected response. Please try again."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            "Walkthrough AI couldn’t update this walkthrough. Please try again."
        );
      }

      await loadHistory(false);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Walkthrough AI couldn’t update this walkthrough. Please try again.";

      Alert.alert(
        walkthrough.is_archived
          ? "Unable to restore walkthrough"
          : "Unable to archive walkthrough",
        message
      );
    } finally {
      setUpdatingWalkthroughId(null);
    }
  }

  function confirmArchiveChange(
    walkthrough: WalkthroughSummary
  ) {
    const action = walkthrough.is_archived
      ? "Restore"
      : "Archive";

    Alert.alert(
      `${action} walkthrough?`,
      walkthrough.is_archived
        ? `Walkthrough #${walkthrough.id} and its inventory, photos, and reports will return to the customer screen.`
        : `Walkthrough #${walkthrough.id} and its inventory, photos, and reports will move to Archived history. You can restore it there.`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: action,
          onPress: () =>
            updateArchiveStatus(walkthrough),
        },
      ]
    );
  }


  async function deleteWalkthrough(
    walkthroughId: number
  ) {
    setDeletingWalkthroughId(walkthroughId);

    try {
      const response = await apiFetch(
        `${API_BASE_URL}/api/walkthroughs/${walkthroughId}`,
        {
          method: "DELETE",
        }
      );

      const responseText = await response.text();

      let data: {
        success: boolean;
        error?: string;
      };

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          "Walkthrough AI received an unexpected response. Please try again."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            "Walkthrough AI couldn’t delete this walkthrough. Please try again."
        );
      }

      setWalkthroughs((currentWalkthroughs) =>
        currentWalkthroughs.filter(
          (walkthrough) =>
            walkthrough.id !== walkthroughId
        )
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Walkthrough AI couldn’t delete this walkthrough. Please try again.";

      Alert.alert(
        "Unable to delete walkthrough",
        message
      );
    } finally {
      setDeletingWalkthroughId(null);
    }
  }

  function confirmDeleteWalkthrough(
    walkthrough: WalkthroughSummary
  ) {
    Alert.alert(
      "Delete permanently?",
      `Walkthrough #${walkthrough.id} and all saved inventory items will be permanently deleted. This cannot be undone.`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete Permanently",
          style: "destructive",
          onPress: () =>
            deleteWalkthrough(walkthrough.id),
        },
      ]
    );
  }

  async function archiveAllActiveWalkthroughs() {
    const activeWalkthroughs = walkthroughs.filter(
      (walkthrough) => !walkthrough.is_archived
    );

    if (activeWalkthroughs.length === 0) {
      return;
    }

    setIsBulkUpdating(true);

    try {
      for (const walkthrough of activeWalkthroughs) {
        const response = await apiFetch(
          `${API_BASE_URL}/api/walkthroughs/${walkthrough.id}/archive`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ is_archived: true }),
          }
        );

        const responseText = await response.text();
        let data: { success: boolean; error?: string };

        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error(
            `Walkthrough #${walkthrough.id} returned an unexpected response.`
          );
        }

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || `Walkthrough #${walkthrough.id} could not be archived.`
          );
        }
      }

      await loadHistory(false);
    } catch (error) {
      Alert.alert(
        "Archive All stopped",
        error instanceof Error
          ? error.message
          : "Walkthrough AI could not archive every walkthrough."
      );
      await loadHistory(false);
    } finally {
      setIsBulkUpdating(false);
    }
  }

  function confirmArchiveAll() {
    const activeCount = walkthroughs.filter(
      (walkthrough) => !walkthrough.is_archived
    ).length;

    if (activeCount === 0) {
      return;
    }

    Alert.alert(
      "Archive all active walkthroughs?",
      `${activeCount} ${activeCount === 1 ? "walkthrough" : "walkthroughs"} will move to Archived history with all associated inventory, photos, and reports.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Archive All",
          onPress: archiveAllActiveWalkthroughs,
        },
      ]
    );
  }

  async function deleteAllArchivedWalkthroughs() {
    const archivedWalkthroughs = walkthroughs.filter(
      (walkthrough) => walkthrough.is_archived
    );

    if (archivedWalkthroughs.length === 0) {
      return;
    }

    setIsBulkUpdating(true);

    try {
      for (const walkthrough of archivedWalkthroughs) {
        const response = await apiFetch(
          `${API_BASE_URL}/api/walkthroughs/${walkthrough.id}`,
          { method: "DELETE" }
        );

        const responseText = await response.text();
        let data: { success: boolean; error?: string };

        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error(
            `Walkthrough #${walkthrough.id} returned an unexpected response.`
          );
        }

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || `Walkthrough #${walkthrough.id} could not be deleted.`
          );
        }
      }

      await loadHistory(false);
    } catch (error) {
      Alert.alert(
        "Delete All stopped",
        error instanceof Error
          ? error.message
          : "Walkthrough AI could not delete every archived walkthrough."
      );
      await loadHistory(false);
    } finally {
      setIsBulkUpdating(false);
    }
  }

  function confirmDeleteAll() {
    const archivedCount = walkthroughs.filter(
      (walkthrough) => walkthrough.is_archived
    ).length;

    if (archivedCount === 0) {
      return;
    }

    Alert.alert(
      "Delete all archived walkthroughs?",
      `${archivedCount} ${archivedCount === 1 ? "walkthrough" : "walkthroughs"} and all saved inventory items will be permanently deleted. This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete All Permanently",
          style: "destructive",
          onPress: deleteAllArchivedWalkthroughs,
        },
      ]
    );
  }

  function renderWalkthrough({
    item,
  }: {
    item: WalkthroughSummary;
  }) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: "/walkthrough-detail",
            params: {
              walkthroughId: String(item.id),
              customerName,
            },
          })
        }
        style={({ pressed }) => [
          styles.historyCard,
          pressed && styles.cardPressed,
        ]}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.cardTitleArea}>
            <Text style={styles.walkthroughTitle}>
              Walkthrough #{item.id}
            </Text>

            <Text style={styles.walkthroughDate}>
              {formatDate(item.completed_at)}
            </Text>
          </View>

          <View style={styles.statusBadge}>
            <Text style={styles.statusBadgeText}>
              {item.status === "completed"
                ? "Completed"
                : item.status}
            </Text>
          </View>
        </View>

        <View style={styles.statRow}>
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>
              {item.item_count}
            </Text>
            <Text style={styles.statLabel}>Items</Text>
          </View>

          <View style={styles.statBox}>
            <Text style={styles.statNumber}>
              {item.photo_count}
            </Text>
            <Text style={styles.statLabel}>Photos</Text>
          </View>

          <View style={styles.statBox}>
            <Text style={styles.statNumber}>
              {item.email_sent ? "Yes" : "No"}
            </Text>
            <Text style={styles.statLabel}>Emailed</Text>
          </View>
        </View>

        {item.workbook_file ? (
          <Text numberOfLines={1} ellipsizeMode="middle" style={styles.fileName}>
            {item.workbook_file}
          </Text>
        ) : null}

        {item.recipient_email ? (
          <Text style={styles.emailText}>
            Sent to {item.recipient_email}
          </Text>
        ) : null}

        {item.email_error ? (
          <Text style={styles.errorText}>
            Email error: {item.email_error}
          </Text>
        ) : null}
        <View style={styles.cardActionRow}>
          <View style={styles.leftActions}>
            <Pressable
              accessibilityRole="button"
              disabled={
                isBulkUpdating ||
                updatingWalkthroughId === item.id ||
                deletingWalkthroughId === item.id
              }
              onPress={(event) => {
                event.stopPropagation();
                confirmArchiveChange(item);
              }}
              style={({ pressed }) => [
                styles.archiveButton,
                item.is_archived &&
                  styles.restoreButton,
                pressed && styles.buttonPressed,
                (updatingWalkthroughId === item.id ||
                  deletingWalkthroughId === item.id) &&
                  styles.buttonDisabled,
              ]}
            >
              {updatingWalkthroughId === item.id ? (
                <ActivityIndicator
                  color={item.is_archived ? palette.success : palette.warning}
                  size="small"
                />
              ) : (
                <Text style={[styles.archiveButtonText, item.is_archived && {color:palette.success}]}>
                  {item.is_archived
                    ? "Restore"
                    : "Archive"}
                </Text>
              )}
            </Pressable>

            {item.is_archived ? (
              <Pressable
                accessibilityRole="button"
                disabled={
                  isBulkUpdating ||
                  deletingWalkthroughId === item.id ||
                  updatingWalkthroughId === item.id
                }
                onPress={(event) => {
                  event.stopPropagation();
                  confirmDeleteWalkthrough(item);
                }}
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.buttonPressed,
                  (deletingWalkthroughId === item.id ||
                    updatingWalkthroughId === item.id) &&
                    styles.buttonDisabled,
                ]}
              >
                {deletingWalkthroughId === item.id ? (
                  <ActivityIndicator
                    color={palette.danger}
                    size="small"
                  />
                ) : (
                  <Text style={styles.deleteButtonText}>
                    Delete
                  </Text>
                )}
              </Pressable>
            ) : null}
          </View>

          <View style={styles.openRow}>
            <Text style={styles.openText}>
              View Items
            </Text>
            <Text style={styles.openArrow}>›</Text>
          </View>
        </View>
      </Pressable>
    );
  }

  return (
    <WorkspaceScreen style={styles.safeArea}>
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
            <Text style={styles.title}>
              Walkthrough History
            </Text>

            <Text
              numberOfLines={1}
              style={styles.subtitle}
            >
              {customerName}
            </Text>
          </View>
        </View>

        <View style={styles.filterRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowArchived(false)}
            style={[
              styles.filterButton,
              !showArchived &&
                styles.filterButtonSelected,
            ]}
          >
            <Text
              style={[
                styles.filterButtonText,
                !showArchived &&
                  styles.filterButtonTextSelected,
              ]}
            >
              Active
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => setShowArchived(true)}
            style={[
              styles.filterButton,
              showArchived &&
                styles.filterButtonSelected,
            ]}
          >
            <Text
              style={[
                styles.filterButtonText,
                showArchived &&
                  styles.filterButtonTextSelected,
              ]}
            >
              Archived
            </Text>
          </Pressable>
        </View>

        {!isLoading && walkthroughs.length > 0 ? (
          <View style={styles.bulkActionBar}>
            <View style={styles.bulkActionTextArea}>
              <Text style={styles.bulkActionTitle}>
                {showArchived ? "Archived walkthroughs" : "Active walkthroughs"}
              </Text>
              <Text style={styles.bulkActionCount}>
                {walkthroughs.filter((item) =>
                  showArchived ? item.is_archived : !item.is_archived
                ).length} shown
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={
                isBulkUpdating ||
                walkthroughs.filter((item) =>
                  showArchived ? item.is_archived : !item.is_archived
                ).length === 0
              }
              onPress={showArchived ? confirmDeleteAll : confirmArchiveAll}
              style={({ pressed }) => [
                styles.bulkActionButton,
                showArchived && styles.bulkDeleteButton,
                pressed && styles.buttonPressed,
                isBulkUpdating && styles.buttonDisabled,
              ]}
            >
              {isBulkUpdating ? (
                <ActivityIndicator
                  size="small"
                  color={showArchived ? palette.danger : palette.warning}
                />
              ) : (
                <Text
                  style={[
                    styles.bulkActionButtonText,
                    showArchived && styles.bulkDeleteButtonText,
                  ]}
                >
                  {showArchived ? "Delete All" : "Archive All"}
                </Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              color={palette.link}
              size="large"
            />
            <Text style={styles.loadingText}>
              Loading walkthroughs…
            </Text>
          </View>
        ) : (
          <FlatList
            ListHeaderComponent={!showArchived ? <PrivateReviews customerId={customerId} customerName={customerName} onSaved={() => loadHistory(false)} /> : null}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={
              walkthroughs.length === 0
                ? styles.emptyList
                : styles.historyList
            }
            data={
              showArchived
                ? walkthroughs.filter(
                    (item) => item.is_archived
                  )
                : walkthroughs.filter(
                    (item) => !item.is_archived
                  )
            }
            keyExtractor={(item) => String(item.id)}
            refreshControl={
              <RefreshControl
                onRefresh={() => {
                  setIsRefreshing(true);
                  loadHistory(false);
                }}
                refreshing={isRefreshing}
                tintColor={palette.blue}
              />
            }
            renderItem={renderWalkthrough}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyIcon}>🗂️</Text>
                <Text style={styles.emptyTitle}>
                  No walkthroughs yet
                </Text>
                <Text style={styles.emptyDescription}>
                  Completed walkthroughs for this customer
                  will appear here automatically.
                </Text>
              </View>
            }
          />
        )}
      </View>
    </WorkspaceScreen>
  );
}

const styles = createPolishedStyles({
  safeArea: {
    flex: 1,
    backgroundColor: palette.canvas,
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
    fontSize: 14,
    marginTop: 3,
  },

  filterRow: {
    flexDirection: "row",
    marginBottom: 14,
    backgroundColor: palette.subtle,
    borderRadius: 13,
    padding: 4,
  },

  filterButton: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  filterButtonSelected: {
    backgroundColor: palette.blue,
  },

  filterButtonText: {
    color: palette.muted,
    fontSize: 13,
    fontWeight: "800",
  },

  filterButtonTextSelected: {
    color: palette.paper,
  },

  bulkActionBar: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 13,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.subtle,
    paddingHorizontal: 12,
    marginBottom: 12,
  },

  bulkActionTextArea: {
    flex: 1,
    paddingRight: 10,
  },

  bulkActionTitle: {
    color: palette.ink,
    fontSize: 12,
    fontWeight: "800",
  },

  bulkActionCount: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 2,
  },

  bulkActionButton: {
    minWidth: 94,
    minHeight: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.warningBg,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },

  bulkDeleteButton: {minHeight: 44,
    borderColor: palette.dangerLine,
    backgroundColor: palette.dangerBg,
  },

  bulkActionButtonText: {
    color: palette.warning,
    fontSize: 12,
    fontWeight: "900",
  },

  bulkDeleteButtonText: {
    color: palette.danger,
  },

  historyList: {
    paddingBottom: 24,
  },

  historyCard: {
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    padding: UI.cardPadding,
    marginBottom: 12,
  },

  cardPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.995 }],
  },

  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },

  cardTitleArea: {
    flex: 1,
    paddingRight: 12,
  },

  walkthroughTitle: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: "800",
  },

  walkthroughDate: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 4,
  },

  statusBadge: {
    backgroundColor: palette.successBg,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  statusBadgeText: {
    color: palette.success,
    fontSize: 12,
    fontWeight: "800",
  },

  statRow: {
    flexDirection: "row",
    marginTop: 16,
    marginBottom: 13,
  },

  statBox: {
    flex: 1,
    backgroundColor: palette.subtle,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    marginRight: 7,
  },

  statNumber: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: "800",
  },

  statLabel: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 3,
  },

  fileName: {
    color: palette.link,
    fontSize: 12,
    lineHeight: 18,
  },

  emailText: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 5,
  },

  errorText: {
    color: palette.danger,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },

  cardActionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: palette.line,
  },

  leftActions: {
    flexDirection: "row",
    alignItems: "center",
  },

  archiveButton: {
    minWidth: 84,
    minHeight: 36,
    borderRadius: 11,
    backgroundColor: palette.warningBg,
    borderWidth: 1,
    borderColor: palette.warningLine,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },

  restoreButton: {minHeight: 44,
    backgroundColor: palette.successBg,
    borderColor: palette.successLine,
  },

  archiveButtonText: {
    color: palette.warning,
    fontSize: 12,
    fontWeight: "800",
  },

  deleteButton: {
    minWidth: 78,
    minHeight: 36,
    borderRadius: 11,
    backgroundColor: palette.dangerBg,
    borderWidth: 1,
    borderColor: palette.dangerLine,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    marginLeft: 8,
  },

  deleteButtonText: {
    color: palette.danger,
    fontSize: 12,
    fontWeight: "800",
  },

  openRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
  },

  openText: {
    color: palette.link,
    fontSize: 13,
    fontWeight: "800",
    marginRight: 5,
  },

  openArrow: {
    color: palette.link,
    fontSize: 22,
    lineHeight: 22,
    fontWeight: "700",
  },

  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    color: palette.muted,
    fontSize: 14,
    marginTop: 12,
  },

  emptyList: {
    flexGrow: 1,
  },

  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 70,
  },

  emptyIcon: {
    fontSize: 42,
    marginBottom: 12,
  },

  emptyTitle: {
    color: palette.ink,
    fontSize: 19,
    fontWeight: "800",
  },

  emptyDescription: {
    color: palette.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 7,
    paddingHorizontal: 25,
  },

  buttonPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },

  buttonDisabled: {
    opacity: 0.45,
  },
});
