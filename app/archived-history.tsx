import { palette } from "../constants/workspace";
import { WorkspaceScreen } from "../components/WorkspaceScreen";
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
  TextInput,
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
  archived_at: string | null;
};

type HistoryResponse = {
  success: boolean;
  walkthroughs?: WalkthroughSummary[];
  walkthrough_count?: number;
  error?: string;
};

function formatDate(value: string | null): string {
  if (!value) {
    return "";
  }

  const parsedDate = new Date(value);

  if (Number.isNaN(parsedDate.getTime())) {
    return value;
  }

  return parsedDate.toLocaleString();
}

export default function ArchivedHistoryScreen() {
  const goBack = useBackTo('history');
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
  const [restoringId, setRestoringId] = useState<
    number | null
  >(null);
  const [searchText, setSearchText] = useState("");

  const loadArchived = useCallback(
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
        const searchParameters = new URLSearchParams({
          include_archived: "true",
          archived_only: "true",
        });

        if (searchText.trim()) {
          searchParameters.set(
            "search",
            searchText.trim()
          );
        }

        const response = await apiFetch(
          `${API_BASE_URL}/api/customers/${customerId}/walkthroughs?${searchParameters.toString()}`
        );

        const responseText = await response.text();

        let data: HistoryResponse;

        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error(
            "The backend returned an unreadable response."
          );
        }

        if (!response.ok || !data.success) {
          throw new Error(
            data.error ||
              "Archived walkthroughs could not be loaded."
          );
        }

        const archivedWalkthroughs =
          (data.walkthroughs || []).filter(
            (item) => item.is_archived
          );

        setWalkthroughs(archivedWalkthroughs);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Archived walkthroughs could not be loaded.";

        Alert.alert(
          "Unable to load archived walkthroughs",
          `${message}\n\nMake sure the backend is running and the phone is connected to the same Wi-Fi network as the MacBook.`
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [customerId, searchText]
  );

  useEffect(() => {
    loadArchived();
  }, [loadArchived]);

  async function restoreWalkthrough(
    walkthrough: WalkthroughSummary
  ) {
    setRestoringId(walkthrough.id);

    try {
      const response = await apiFetch(
        `${API_BASE_URL}/api/walkthroughs/${walkthrough.id}/archive`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            is_archived: false,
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
          "The backend returned an unreadable response."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            "The walkthrough could not be restored."
        );
      }

      setWalkthroughs((currentWalkthroughs) =>
        currentWalkthroughs.filter(
          (item) => item.id !== walkthrough.id
        )
      );

      Alert.alert(
        "Walkthrough restored",
        `Walkthrough #${walkthrough.id} is visible in normal history again.`
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "The walkthrough could not be restored.";

      Alert.alert(
        "Unable to restore walkthrough",
        message
      );
    } finally {
      setRestoringId(null);
    }
  }

  function confirmRestore(
    walkthrough: WalkthroughSummary
  ) {
    Alert.alert(
      "Restore walkthrough?",
      `Walkthrough #${walkthrough.id} will return to the customer's normal history.`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Restore",
          onPress: () =>
            restoreWalkthrough(walkthrough),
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
              Completed {formatDate(item.completed_at)}
            </Text>

            {item.archived_at ? (
              <Text style={styles.archivedDate}>
                Archived {formatDate(item.archived_at)}
              </Text>
            ) : null}
          </View>

          <View style={styles.archivedBadge}>
            <Text style={styles.archivedBadgeText}>
              Archived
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
          <Text style={styles.fileName}>
            {item.workbook_file}
          </Text>
        ) : null}

        {item.recipient_email ? (
          <Text style={styles.emailText}>
            Sent to {item.recipient_email}
          </Text>
        ) : null}

        <View style={styles.actionRow}>
          <Pressable
            accessibilityRole="button"
            disabled={restoringId === item.id}
            onPress={(event) => {
              event.stopPropagation();
              confirmRestore(item);
            }}
            style={({ pressed }) => [
              styles.restoreButton,
              pressed && styles.buttonPressed,
              restoringId === item.id &&
                styles.buttonDisabled,
            ]}
          >
            {restoringId === item.id ? (
              <ActivityIndicator
                color={palette.success}
                size="small"
              />
            ) : (
              <Text style={styles.restoreButtonText}>
                Restore
              </Text>
            )}
          </Pressable>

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
              Archived Walkthroughs
            </Text>

            <Text
              numberOfLines={1}
              style={styles.subtitle}
            >
              {customerName}
            </Text>
          </View>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setSearchText}
            onSubmitEditing={() => loadArchived()}
            placeholder="Search archived walkthroughs"
            placeholderTextColor={palette.faint}
            returnKeyType="search"
            style={styles.searchInput}
            value={searchText}
          />

          <Pressable
            accessibilityRole="button"
            onPress={() => loadArchived()}
            style={({ pressed }) => [
              styles.searchButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.searchButtonText}>
              Search
            </Text>
          </Pressable>
        </View>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              color={palette.link}
              size="large"
            />
            <Text style={styles.loadingText}>
              Loading archived walkthroughs…
            </Text>
          </View>
        ) : (
          <FlatList
            contentContainerStyle={
              walkthroughs.length === 0
                ? styles.emptyList
                : styles.historyList
            }
            data={walkthroughs}
            keyExtractor={(item) => String(item.id)}
            refreshControl={
              <RefreshControl
                onRefresh={() => {
                  setIsRefreshing(true);
                  loadArchived(false);
                }}
                refreshing={isRefreshing}
                tintColor={palette.blue}
              />
            }
            renderItem={renderWalkthrough}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyIcon}>📦</Text>

                <Text style={styles.emptyTitle}>
                  No archived walkthroughs
                </Text>

                <Text style={styles.emptyDescription}>
                  Walkthroughs archived from normal history
                  will appear here.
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

  searchRow: {
    flexDirection: "row",
    marginBottom: 14,
  },

  searchInput: { minWidth: 0,
    flex: 1,
    minHeight: 48,
    borderRadius: 13,
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.field,
    color: palette.ink,
    fontSize: 14,
    paddingHorizontal: 14,
    marginRight: 8,
  },

  searchButton: {
    minHeight: 48,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.blue,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 15,
  },

  searchButtonText: {
    color: palette.paper,
    fontSize: 13,
    fontWeight: "800",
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

  archivedDate: {
    color: palette.muted,
    fontSize: 12,
    marginTop: 3,
  },

  archivedBadge: {
    backgroundColor: palette.warningBg,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  archivedBadgeText: {
    color: palette.muted,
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

  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: palette.line,
  },

  restoreButton: {
    minWidth: 82,
    minHeight: 36,
    borderRadius: 11,
    backgroundColor: palette.successBg,
    borderWidth: 1,
    borderColor: palette.successLine,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },

  restoreButtonText: {
    color: palette.success,
    fontSize: 12,
    fontWeight: "800",
  },

  openRow: {
    flexDirection: "row",
    alignItems: "center",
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
