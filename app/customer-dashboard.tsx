import { palette } from "../constants/workspace";
import { WorkspaceScreen } from "../components/WorkspaceScreen";
import { CustomerLogo } from "../components/CustomerLogo";
import { useBackTo } from "../lib/back-navigation";
import { createPolishedStyles } from "../lib/polished-styles";
import { UI } from "../constants/design";
import { Ionicons } from "@expo/vector-icons";
import { Alert } from "../lib/alerts";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { API_BASE_URL, apiFetch } from "../lib/api";

type Customer = {
  id: number;
  company_name: string;
  contact_name: string | null;
  email: string | null;
  notes: string | null;
  logo_url?: string | null;
};

type Walkthrough = {
  id: number;
  item_count: number;
  photo_count: number;
  email_sent: boolean;
  completed_at: string;
};

type Vendor = {
  vendor: string;
  item_count: number;
  last_seen_at: string | null;
};

type LocationSummary = {
  name: string;
  item_count: number;
  photo_count: number;
  walkthrough_count: number;
  last_seen_at: string | null;
};

type Dashboard = {
  customer: Customer;
  total_walkthroughs: number;
  total_inventory_items: number;
  total_photos: number;
  archived_walkthroughs: number;
  review_item_count: number;
  last_walkthrough_at: string | null;
  recent_walkthroughs: Walkthrough[];
  recent_vendors: Vendor[];
  locations: LocationSummary[];
  is_demo?: boolean;
  is_read_only?: boolean;
};

type CustomerResponse = {
  success: boolean;
  customer?: Customer;
  error?: string;
};

function formatDate(value: string | null) {
  if (!value) return "No walkthroughs yet";

  const date = new Date(
    /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`,
  );

  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function countLabel(count: number, singular: string) {
  return `${count} ${count === 1 ? singular : `${singular}s`}`;
}

export default function CustomerDashboardScreen() {
  const goBack = useBackTo("home");
  const { width, fontScale } = useWindowDimensions();
  const wideLayout = width >= 760 && fontScale <= 1.2;
  const params = useLocalSearchParams<{
    customerId?: string;
    customerName?: string;
    readOnly?: string;
    demo?: string;
  }>();

  const customerId = Number(params.customerId || 0);
  const fallback =
    typeof params.customerName === "string" ? params.customerName : "Customer";
  const requestedReadOnly =
    params.readOnly === "true" || params.demo === "true";

  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const latestRequest = useRef(0);

  const load = useCallback(
    async (show = true) => {
      if (!customerId) return;

      const request = ++latestRequest.current;
      if (show) setLoading(true);

      try {
        const [dashboardResponse, customerResponse] = await Promise.all([
          apiFetch(`${API_BASE_URL}/api/customers/${customerId}/dashboard`),
          apiFetch(`${API_BASE_URL}/api/customers/${customerId}`),
        ]);

        const dashboardData = await dashboardResponse.json();
        const customerData: CustomerResponse = await customerResponse.json();

        if (request !== latestRequest.current) return;

        if (!dashboardResponse.ok || !dashboardData.success) {
          throw new Error(dashboardData.error || "Dashboard unavailable");
        }

        if (
          !customerResponse.ok ||
          !customerData.success ||
          !customerData.customer
        ) {
          throw new Error(customerData.error || "Customer details unavailable");
        }

        setDashboard({
          ...dashboardData.dashboard,
          customer: {
            ...dashboardData.dashboard.customer,
            logo_url: customerData.customer.logo_url || null,
          },
        });
      } catch (error) {
        if (request !== latestRequest.current) return;
        setDashboard(null);
        Alert.alert(
          "Unable to load dashboard",
          error instanceof Error ? error.message : "Dashboard unavailable",
        );
      } finally {
        if (request === latestRequest.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [customerId],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        latestRequest.current++;
      };
    }, [load]),
  );

  const name = dashboard?.customer.company_name || fallback;
  const isReadOnly = requestedReadOnly || Boolean(dashboard?.is_read_only);
  const active = Math.max(
    0,
    (dashboard?.total_walkthroughs || 0) -
      (dashboard?.archived_walkthroughs || 0),
  );

  const openReport = (reportType: string, vendor = "") =>
    router.push({
      pathname: "/customer-report",
      params: {
        customerId: String(customerId),
        customerName: name,
        reportType,
        readOnly: isReadOnly ? "true" : "false",
        ...(vendor ? { vendor } : {}),
      },
    });

  const openLocation = (location: LocationSummary) =>
    router.push({
      pathname: "/location-detail",
      params: {
        customerId: String(customerId),
        customerName: name,
        location: location.name,
        photoCount: String(location.photo_count),
        itemCount: String(location.item_count),
        readOnly: isReadOnly ? "true" : "false",
      },
    });

  const openWalkthrough = (id: number) =>
    router.push({
      pathname: "/walkthrough-detail",
      params: {
        walkthroughId: String(id),
        customerName: name,
        readOnly: isReadOnly ? "true" : "false",
      },
    });

  return (
    <WorkspaceScreen style={s.safe}>
      <View style={s.container}>
        <View style={s.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => goBack()}
            style={s.back}
          >
            <Ionicons name="chevron-back" size={24} color={palette.link} />
          </Pressable>

          {dashboard && (
            <View
              style={[s.logoFrame, wideLayout && { width: 108, height: 72 }]}
            >
              <CustomerLogo
                name={dashboard.customer.company_name}
                uri={dashboard.customer.logo_url}
                size={40}
              />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={s.titleRow}>
              <Text style={s.title} accessibilityRole="header">
                {name}
              </Text>

              {isReadOnly ? (
                <View style={s.readOnlyBadge}>
                  <Text style={s.readOnlyBadgeText}>VIEW ONLY</Text>
                </View>
              ) : null}
            </View>

            <Text numberOfLines={1} style={s.subtitle}>
              Customer overview
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={s.center}>
            <ActivityIndicator size="large" color={palette.link} />
            <Text style={s.loading}>Loading dashboard…</Text>
          </View>
        ) : dashboard ? (
          <FlatList
            data={dashboard.recent_walkthroughs}
            keyExtractor={(item) => String(item.id)}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={s.content}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  load(false);
                }}
                tintColor={palette.blue}
              />
            }
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                onPress={() => openWalkthrough(item.id)}
                style={s.walkCard}
              >
                <View style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.walkTitle}>Walkthrough #{item.id}</Text>
                    <Text style={s.muted}>{formatDate(item.completed_at)}</Text>
                  </View>
                  <Text style={s.arrow}>›</Text>
                </View>

                <Text style={s.walkSummary}>
                  {item.item_count} items • {item.photo_count} photos
                  {item.email_sent ? " • Emailed" : ""}
                </Text>
              </Pressable>
            )}
            ListHeaderComponent={
              <>
                {!isReadOnly ? (
                  <View
                    style={[
                      { marginBottom: 18, gap: 10 },
                      wideLayout && {
                        flexDirection: "row",
                        flexWrap: "wrap",
                        alignItems: "center",
                      },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: "/walkthrough",
                          params: {
                            customerId: String(customerId),
                            customerName: name,
                            customerEmail: dashboard.customer.email || "",
                            contactName: dashboard.customer.contact_name || "",
                          },
                        })
                      }
                      style={{
                        flexGrow: wideLayout ? 1 : 0,
                        backgroundColor: palette.blue,
                        minHeight: UI.controlHeight,
                        paddingVertical: 12,
                        paddingHorizontal: 14,
                        justifyContent: "center",
                        borderRadius: UI.cardRadius,
                      }}
                    >
                      <Text
                        style={{
                          color: palette.paper,
                          textAlign: "center",
                          fontWeight: "700",
                          fontSize: 16,
                        }}
                      >
                        Start walkthrough
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: "/shared",
                          params: {
                            customerId: String(customerId),
                            customerName: name,
                          },
                        })
                      }
                      style={{
                        backgroundColor: palette.tint,
                        padding: 14,
                        borderRadius: 12,
                        minHeight: 48,
                        justifyContent: "center",
                        flexGrow: wideLayout ? 1 : 0,
                      }}
                    >
                      <Text
                        style={{
                          color: palette.link,
                          textAlign: "center",
                          fontWeight: "700",
                        }}
                      >
                        Team walkthrough & customer access
                      </Text>
                    </Pressable>
                    <View
                      style={{
                        flexDirection: "row",
                        gap: 10,
                        flexGrow: 1,
                        minWidth: wideLayout ? 230 : 0,
                      }}
                    >
                      {[
                        { label: "History", route: "/history" },
                        { label: "Edit customer", route: "/customer-edit" },
                      ].map((action) => (
                        <Pressable
                          key={action.route}
                          accessibilityRole="button"
                          onPress={() =>
                            router.push({
                              pathname: action.route as any,
                              params: {
                                customerId: String(customerId),
                                customerName: name,
                              },
                            })
                          }
                          style={{
                            flex: 1,
                            minHeight: 48,
                            paddingVertical: 10,
                            paddingHorizontal: 12,
                            justifyContent: "center",
                            borderRadius: UI.cardRadius,
                            borderWidth: 1,
                            borderColor: palette.line,
                            backgroundColor: palette.paper,
                          }}
                        >
                          <Text
                            style={{
                              color: palette.link,
                              textAlign: "center",
                              fontWeight: "600",
                            }}
                          >
                            {action.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}
                {isReadOnly ||
                dashboard.customer.contact_name ||
                dashboard.customer.email ||
                dashboard.customer.notes ? (
                  <View style={s.customerCard}>
                    {isReadOnly ? (
                      <Text style={s.demoLabel}>
                        {dashboard.is_demo
                          ? "DEMO CUSTOMER · READ ONLY"
                          : "SHARED CUSTOMER · HISTORY ACCESS"}
                      </Text>
                    ) : null}

                    <View style={s.customerIdentityRow}>
                      <View style={s.customerText}>
                        {dashboard.customer.contact_name ? (
                          <Text style={s.detail}>
                            {dashboard.customer.contact_name}
                          </Text>
                        ) : null}

                        {dashboard.customer.email ? (
                          <Text style={s.detail}>
                            {dashboard.customer.email}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    {dashboard.customer.notes ? (
                      <Text style={s.notes}>{dashboard.customer.notes}</Text>
                    ) : null}
                  </View>
                ) : null}

                {isReadOnly && dashboard.archived_walkthroughs > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openReport("archived")}
                    style={s.last}
                  >
                    <Text style={s.hint}>View archived history ›</Text>
                  </Pressable>
                ) : null}
                {active === 0 ? (
                  <View style={s.last}>
                    <Text style={s.lastText}>No active walkthroughs</Text>
                    <Text style={s.muted}>
                      {isReadOnly
                        ? "Active walkthroughs will appear here."
                        : "Start a walkthrough or restore one from History."}
                    </Text>
                  </View>
                ) : (
                  <>
                    {dashboard.last_walkthrough_at && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openReport("last")}
                        style={[
                          s.last,
                          {
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                          },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={s.eyebrow}>Latest walkthrough</Text>
                          <Text style={s.lastText}>
                            {formatDate(dashboard.last_walkthrough_at)}
                          </Text>
                        </View>
                        <Text style={[s.hint, { marginTop: 0, fontSize: 14 }]}>
                          Open report ›
                        </Text>
                      </Pressable>
                    )}
                    <View style={s.stats}>
                      {[
                        [active, "Walkthroughs", "walkthroughs"],
                        [
                          dashboard.total_inventory_items,
                          "Unique parts",
                          "inventory",
                        ],
                        [dashboard.total_photos, "Photos", "photos"],
                        [
                          dashboard.review_item_count,
                          "Missing details",
                          "review",
                        ],
                      ].map(([number, label, report]) => (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${number} ${label}. Open report.`}
                          key={String(label)}
                          onPress={() => openReport(String(report))}
                          style={[s.stat, wideLayout && s.statTablet]}
                        >
                          <View style={s.statPanel}>
                            <Text style={s.statNum}>{String(number)}</Text>
                            <Text style={s.statLabel}>{String(label)}</Text>
                          </View>
                        </Pressable>
                      ))}
                    </View>

                    <Text style={s.statsHint}>
                      Unique parts are counted once. Rows with missing details
                      include repeat sightings across reports.
                    </Text>

                    <View style={wideLayout && s.sectionColumns}>
                      <View style={wideLayout && s.sectionColumn}>
                        <Text style={s.section}>Locations</Text>

                        <View style={s.listCard}>
                          {dashboard.locations.length ? (
                            dashboard.locations.map((location, index) => (
                              <Pressable
                                accessibilityRole="button"
                                key={location.name}
                                onPress={() => openLocation(location)}
                                style={[
                                  s.listRow,
                                  index === dashboard.locations.length - 1 &&
                                    s.lastRow,
                                ]}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={s.listName}>
                                    {location.name}
                                  </Text>
                                  <Text style={s.muted}>
                                    {countLabel(location.photo_count, "photo")}{" "}
                                    • {countLabel(location.item_count, "item")}{" "}
                                    •{" "}
                                    {countLabel(
                                      location.walkthrough_count,
                                      "walkthrough",
                                    )}
                                  </Text>
                                </View>

                                <Text style={s.arrow}>›</Text>
                              </Pressable>
                            ))
                          ) : (
                            <Text style={s.empty}>
                              Locations will appear after a walkthrough is
                              finalized.
                            </Text>
                          )}
                        </View>
                      </View>
                      <View style={wideLayout && s.sectionColumn}>
                        <Text style={s.section}>Recent Vendors</Text>

                        <View style={s.listCard}>
                          {dashboard.recent_vendors.length ? (
                            dashboard.recent_vendors.map((vendor, index) => (
                              <Pressable
                                accessibilityRole="button"
                                key={vendor.vendor}
                                onPress={() =>
                                  openReport("vendor", vendor.vendor)
                                }
                                style={[
                                  s.listRow,
                                  index ===
                                    dashboard.recent_vendors.length - 1 &&
                                    s.lastRow,
                                ]}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={s.listName}>
                                    {vendor.vendor}
                                  </Text>
                                  <Text style={s.muted}>
                                    Last seen {formatDate(vendor.last_seen_at)}
                                  </Text>
                                </View>

                                <View style={s.badge}>
                                  <Text style={s.badgeText}>
                                    {vendor.item_count}
                                  </Text>
                                </View>

                                <Text style={s.arrow}>›</Text>
                              </Pressable>
                            ))
                          ) : (
                            <Text style={s.empty}>No vendors saved yet.</Text>
                          )}
                        </View>
                      </View>
                    </View>

                    <View style={s.sectionRow}>
                      <Text style={s.section}>Recent Walkthroughs</Text>

                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          isReadOnly
                            ? openReport("walkthroughs")
                            : router.push({
                                pathname: "/history",
                                params: {
                                  customerId: String(customerId),
                                  customerName: name,
                                },
                              })
                        }
                      >
                        <Text style={s.viewAll}>View All</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </>
            }
            ListEmptyComponent={
              active > 0 ? (
                <Text style={s.empty}>
                  No active walkthroughs are available.
                </Text>
              ) : null
            }
          />
        ) : (
          <View style={s.center}>
            <Text style={s.empty}>Dashboard unavailable.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => load()}
              style={s.retryButton}
            >
              <Text style={s.hint}>Try again</Text>
            </Pressable>
          </View>
        )}
      </View>
    </WorkspaceScreen>
  );
}

const s = createPolishedStyles({
  safe: {
    flex: 1,
    backgroundColor: palette.canvas,
  },
  container: {
    width: "100%",
    maxWidth: 1180,
    alignSelf: "center",
    flex: 1,
    paddingHorizontal: UI.screenPadding,
    paddingTop: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  back: {
    flexShrink: 0,
    width: UI.navigationSize,
    height: UI.navigationSize,
    borderRadius: 14,
    backgroundColor: palette.tint,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 13,
  },
  backText: {
    color: palette.link,
    fontSize: 34,
    lineHeight: 36,
    marginTop: -3,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  title: {
    flexShrink: 1,
    lineHeight: 28,
    color: palette.ink,
    fontSize: UI.pageTitle,
    fontWeight: "800",
  },
  readOnlyBadge: {
    borderRadius: 999,
    backgroundColor: palette.successBg,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  readOnlyBadgeText: {
    color: palette.success,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  subtitle: {
    color: palette.muted,
    fontSize: 14,
    marginTop: 3,
  },
  content: {
    paddingBottom: 30,
  },
  demoLabel: {
    color: palette.success,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  customerCard: {
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    padding: UI.cardPadding,
    marginBottom: 12,
  },
  customerIdentityRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  logoFrame: {
    width: 64,
    height: 56,
    borderRadius: 14,
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 2,
    marginRight: 12,
    overflow: "hidden",
  },
  customerText: { minWidth: 0, flex: 1 },
  detail: {
    color: palette.link,
    fontSize: 13,
    marginTop: 5,
  },
  notes: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 10,
  },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: -5,
  },
  stat: {
    width: "50%",
    paddingHorizontal: 5,
    marginBottom: 10,
  },
  statTablet: { width: "25%" },
  statPanel: {
    flex: 1,
    minHeight: 74,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: UI.cardRadius,
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.line,
  },
  statNum: {
    color: palette.link,
    fontSize: UI.metricValue,
    lineHeight: 24,
    fontWeight: "700",
    textAlign: "center",
  },
  statLabel: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 16,
    minHeight: 32,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 2,
  },
  statsHint: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  last: {
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    padding: UI.cardPadding,
    marginBottom: 12,
  },
  retryButton: {
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  eyebrow: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  lastText: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: "700",
    marginTop: 5,
  },
  hint: {
    color: palette.link,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 7,
  },
  section: {
    color: palette.ink,
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 10,
  },
  sectionColumns: { flexDirection: "row", gap: 20 },
  sectionColumn: { flex: 1, minWidth: 0 },
  sectionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  viewAll: {
    color: palette.link,
    fontWeight: "800",
    marginBottom: 10,
  },
  listCard: {
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: 14,
    marginBottom: 18,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  listName: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: "800",
  },
  muted: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 15,
    marginTop: 3,
  },
  badge: {
    minWidth: 34,
    height: 28,
    borderRadius: 9,
    backgroundColor: palette.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: palette.paper,
    fontSize: 12,
    fontWeight: "800",
  },
  arrow: {
    color: palette.link,
    fontSize: 25,
    fontWeight: "800",
    marginLeft: 8,
  },
  walkCard: {
    backgroundColor: palette.paper,
    borderRadius: UI.cardRadius,
    borderWidth: 1,
    borderColor: palette.line,
    padding: UI.cardPadding,
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  walkTitle: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: "800",
  },
  walkSummary: {
    color: palette.link,
    fontSize: 12,
    marginTop: 10,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loading: {
    color: palette.muted,
    fontSize: 14,
    marginTop: 12,
  },
  empty: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    paddingVertical: 18,
  },
});
