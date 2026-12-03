import { StudioSwitch } from "../components/StudioSwitch";
import { showStudio } from "../lib/studio/visibility";
import { CustomerLogo } from "../components/CustomerLogo";
import { DirectoryNavigation } from "../components/DirectoryNavigation";
import { directoryLayout } from "../lib/customer-directory";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { ResumeWalkthrough } from "../components/ResumeWalkthrough";
import { Alert } from "../lib/alerts";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  useWindowDimensions,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { API_BASE_URL, apiFetch } from "../lib/api";

import { useAuth } from "../contexts/AuthContext";

type Customer = {
  id: number;
  company_name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  notes: string | null;
  logo_path?: string | null;
  logo_url?: string | null;
  is_archived: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
  is_read_only?: boolean;
};

type CustomerResponse = {
  success: boolean;
  customers?: Customer[];
  customer?: Customer;
  error?: string;
  message?: string;
};

type DemoCustomerResponse = {
  success: boolean;
  demo_customer?: Customer | null;
  error?: string;
};

export default function HomeScreen() {
  const { session, workspace } = useAuth();
  const { width, fontScale } = useWindowDimensions();
  const layout = directoryLayout(width, fontScale);
  const list = useRef<FlatList<Customer>>(null);
  const latestRequest = useRef(0);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [demoCustomer, setDemoCustomer] = useState<Customer | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdatingCustomer, setIsUpdatingCustomer] = useState(false);
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [customerView, setCustomerView] = useState<"active" | "archived">("active");

  const [companyName, setCompanyName] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [notes, setNotes] = useState("");
  const contactRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const [isKeyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const loadDemoCustomer = useCallback(async () => {
    try {
      const response = await apiFetch(`${API_BASE_URL}/api/demo-customer`);
      const responseText = await response.text();
      const data: DemoCustomerResponse = JSON.parse(responseText);

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Demo customer unavailable.");
      }

      setDemoCustomer(data.demo_customer || null);
    } catch {
      setDemoCustomer(null);
    }
  }, []);

  const loadCustomers = useCallback(
    async (showLoadingIndicator: boolean = true) => {
      const request = ++latestRequest.current;
      if (showLoadingIndicator) {
        setIsLoading(true);
      }

      try {
        const queryParts = [`archived=${customerView === "archived" ? "true" : "false"}`];

        if (searchText.trim()) {
          queryParts.push(`search=${encodeURIComponent(searchText.trim())}`);
        }

        const query = `?${queryParts.join("&")}`;

        const response = await apiFetch(`${API_BASE_URL}/api/customers${query}`);

        const responseText = await response.text();

        let data: CustomerResponse;

        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error("Walkthrough AI received an unexpected response. Please try again.");
        }

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || "Walkthrough AI couldn’t load your customers. Please try again.",
          );
        }

        if (request !== latestRequest.current) return;
        const loadedCustomers = data.customers || [];

        setCustomers(loadedCustomers);

        setSelectedCustomerId((currentId) => {
          if (currentId !== null && loadedCustomers.some((customer) => customer.id === currentId)) {
            return currentId;
          }

          return null;
        });
      } catch (error) {
        if (request !== latestRequest.current) return;
        if (showLoadingIndicator) setCustomers([]);
        const message =
          error instanceof Error
            ? error.message
            : "Walkthrough AI couldn’t load your customers. Please try again.";

        Alert.alert("Connection problem", `${message}\n\nCheck your internet connection and try again.`);
      } finally {
        if (request === latestRequest.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [customerView, searchText],
  );

  useFocusEffect(
    useCallback(() => {
      void loadDemoCustomer();
    }, [loadDemoCustomer]),
  );
  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => void loadCustomers(), searchText.trim() ? 220 : 0);
      return () => {
        clearTimeout(timer);
        latestRequest.current += 1;
      };
    }, [loadCustomers, searchText]),
  );

  function resetNewCustomerForm() {
    setCompanyName("");
    setContactName("");
    setEmail("");
    setPhone("");
    setCity("");
    setState("");
    setPostalCode("");
    setNotes("");
  }

  function toggleNewCustomerForm() {
    setShowNewCustomerForm((currentValue) => !currentValue);
  }

  async function saveCustomer() {
    const cleanedCompanyName = companyName.trim();

    if (!cleanedCompanyName) {
      Alert.alert("Company name required", "Enter the customer or company name before saving.");
      return;
    }

    setIsSaving(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/api/customers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          company_name: cleanedCompanyName,
          contact_name: contactName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          city: city.trim(),
          state: state.trim(),
          postal_code: postalCode.trim(),
          notes: notes.trim(),
        }),
      });

      const responseText = await response.text();

      let data: CustomerResponse;

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error("Walkthrough AI received an unexpected response. Please try again.");
      }

      if (!response.ok || !data.success || !data.customer) {
        throw new Error(data.error || "Walkthrough AI couldn’t save this customer. Please try again.");
      }

      const newCustomer = data.customer;

      latestRequest.current += 1;
      setIsLoading(false);
      setIsRefreshing(false);
      setSearchText("");
      setCustomers((currentCustomers) => {
        const updatedCustomers = [
          ...currentCustomers.filter((c) => c.id !== newCustomer.id),
          newCustomer,
        ];

        return updatedCustomers.sort((first, second) =>
          first.company_name.localeCompare(second.company_name, undefined, {
            sensitivity: "base",
          }),
        );
      });

      if (!searchText) void loadCustomers(false);
      setSelectedCustomerId(newCustomer.id);
      resetNewCustomerForm();
      setShowNewCustomerForm(false);

      Alert.alert("Customer saved", `${newCustomer.company_name} was added successfully.`);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Walkthrough AI couldn’t save this customer. Please try again.";

      Alert.alert("Unable to save customer", message);
    } finally {
      setIsSaving(false);
    }
  }

  function openDemoDashboard() {
    if (!demoCustomer) {
      return;
    }

    router.push({
      pathname: "/customer-dashboard",
      params: {
        customerId: String(demoCustomer.id),
        customerName: demoCustomer.company_name,
        readOnly: "true",
        demo: "true",
      },
    });
  }

  function startWalkthrough() {
    const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);

    if (!selectedCustomer) {
      Alert.alert("Select a customer", "Choose a saved customer before starting the walkthrough.");
      return;
    }

    router.push({
      pathname: "/walkthrough",
      params: {
        customerId: String(selectedCustomer.id),
        customerName: selectedCustomer.company_name,
        customerEmail: selectedCustomer.email || "",
        contactName: selectedCustomer.contact_name || "",
      },
    });
  }

  function viewHistory() {
    const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);

    if (!selectedCustomer) {
      Alert.alert("Select a customer", "Choose a saved customer before viewing walkthrough history.");
      return;
    }

    router.push({
      pathname: "/history",
      params: {
        customerId: String(selectedCustomer.id),
        customerName: selectedCustomer.company_name,
      },
    });
  }

  function editCustomer() {
    const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);

    if (!selectedCustomer) {
      Alert.alert("Select a customer", "Choose a saved customer before editing customer information.");
      return;
    }

    router.push({
      pathname: "/customer-edit",
      params: {
        customerId: String(selectedCustomer.id),
      },
    });
  }

  function viewDashboard() {
    const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);

    if (!selectedCustomer) {
      Alert.alert("Select a customer", "Choose a saved customer before viewing the customer dashboard.");
      return;
    }

    router.push({
      pathname: "/customer-dashboard",
      params: {
        customerId: String(selectedCustomer.id),
        customerName: selectedCustomer.company_name,
      },
    });
  }

  async function restoreCustomer(customer: Customer) {
    setIsUpdatingCustomer(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/api/customers/${customer.id}/archive`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ is_archived: false }),
      });

      const responseText = await response.text();
      let data: CustomerResponse;

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error("Walkthrough AI received an unexpected response. Please try again.");
      }

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Walkthrough AI couldn’t restore this customer.");
      }

      setCustomers((currentCustomers) => currentCustomers.filter((item) => item.id !== customer.id));
      setSelectedCustomerId(null);

      Alert.alert("Customer restored", `${customer.company_name} is active again.`);
    } catch (error) {
      Alert.alert(
        "Unable to restore customer",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setIsUpdatingCustomer(false);
    }
  }

  function confirmRestoreCustomer() {
    if (!selectedCustomer) {
      return;
    }

    Alert.alert(
      "Restore customer?",
      `${selectedCustomer.company_name} will return to your active customer list.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore",
          onPress: () => restoreCustomer(selectedCustomer),
        },
      ],
    );
  }

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);

  function home() {
    Keyboard.dismiss();
    setShowNewCustomerForm(false);
    setCustomerView("active");
    setSearchText("");
    setSelectedCustomerId(null);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  }

  const archived = customerView === "archived";
  const heading = (
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, layout.stacked && { fontSize: 27 }]}>
        Customers
      </Text>
      {!archived && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showNewCustomerForm ? "Cancel" : "Add customer"}
          onPress={toggleNewCustomerForm}
          style={({ pressed }) => [styles.addCustomerButton, pressed && styles.buttonPressed]}
        >
          <Ionicons name={showNewCustomerForm ? "close" : "add"} size={21} color="white" />
          <Text style={styles.addCustomerButtonText}>
            {showNewCustomerForm ? "Cancel" : width < 370 || fontScale > 1.25 ? "Add" : "Add customer"}
          </Text>
        </Pressable>
      )}
    </View>
  );

  const header = (
    <>
      {heading}
      <View style={[styles.toolbar, layout.stacked && styles.stacked]}>
        <View style={styles.tabs}>
          {(["active", "archived"] as const).map((view) => {
            const selected = customerView === view;
            return (
              <Pressable
                key={view}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => {
                  if (selected) return;
                  setSelectedCustomerId(null);
                  setIsLoading(true);
                  setCustomerView(view);
                }}
                style={[styles.tab, selected && styles.activeTab]}
              >
                <Text style={[styles.tabText, selected && styles.activeText]}>
                  {view === "active" ? "Active" : "Archived"}
                  {selected && !isLoading ? ` (${customers.length})` : ""}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={[styles.searchRow, !layout.stacked && { width: "44%", maxWidth: 425 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search"
            style={styles.iconButton}
            onPress={() => void loadCustomers()}
          >
            <Ionicons name="search-outline" size={21} color="#42536B" />
          </Pressable>
          <TextInput
            accessibilityLabel="Search customers"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setSearchText}
            onSubmitEditing={() => void loadCustomers()}
            placeholder="Search customers"
            placeholderTextColor="#5D6E83"
            returnKeyType="search"
            style={styles.searchInput}
            value={searchText}
          />
          {!!searchText && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={styles.iconButton}
              onPress={() => setSearchText("")}
            >
              <Ionicons name="close-circle" size={20} color="#42536B" />
            </Pressable>
          )}
        </View>
      </View>
      <ResumeWalkthrough />
      {demoCustomer && (
        <Pressable accessibilityRole="button" onPress={openDemoDashboard} style={styles.demo}>
          <Ionicons name="eye-outline" size={22} color="#164CA5" />
          <Text style={styles.demoText}>Demo workspace · {demoCustomer.company_name} · View only</Text>
          <Ionicons name="chevron-forward" size={18} color="#164CA5" />
        </Pressable>
      )}
    </>
  );

  function renderCustomer({ item }: { item: Customer }) {
    const selected = selectedCustomerId === item.id;
    const label = [item.company_name, item.city, item.state].filter(Boolean).join(", ");
    return (
      <View
        style={{
          width: `${100 / layout.columns}%`,
          paddingHorizontal: layout.gap / 2,
          paddingBottom: layout.gap,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected }}
          accessibilityLabel={
            archived ? `${selected ? "Deselect" : "Manage"} archived customer ${label}` : `Open ${label}`
          }
          onPress={() => {
            if (archived) setSelectedCustomerId((current) => (current === item.id ? null : item.id));
            else
              router.push({
                pathname: "/customer-dashboard",
                params: { customerId: String(item.id), customerName: item.company_name },
              });
          }}
          style={({ pressed }) => [
            styles.card,
            selected && styles.selected,
            pressed && styles.buttonPressed,
          ]}
        >
          <View style={{ height: layout.logoHeight }}>
            <CustomerLogo
              name={item.company_name}
              uri={item.logo_url}
              size={Math.round(layout.logoHeight * 0.55)}
            />
          </View>
          <View
            style={[
              styles.caption,
              layout.compact && styles.compactCaption,
              selected && { backgroundColor: blue },
            ]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={[styles.company, { fontSize: layout.compact ? 15 : width >= 1300 ? 23 : 19 }]}
              >
                {item.company_name}
              </Text>
              {!!(item.city || item.state) && (
                <Text style={{ color: "#C8D9EF", fontSize: 13, marginTop: 3 }}>
                  {[item.city, item.state].filter(Boolean).join(", ")}
                </Text>
              )}
            </View>
            <Ionicons
              name={archived ? (selected ? "checkmark-circle" : "archive-outline") : "arrow-forward"}
              color="white"
              size={layout.compact ? 17 : 23}
            />
          </View>
        </Pressable>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.flex, layout.sidebar && { flexDirection: "row" }]}
      >
        <DirectoryNavigation
          railWidth={layout.railWidth}
          name={workspace?.name || session?.user.email || "Account"}
          email={session?.user.email || ""}
          onHome={home}
        />
        <View style={styles.canvas}>
          {showStudio(session?.user.id) ? <StudioSwitch /> : null}
          <View style={styles.content}>
            {showNewCustomerForm ? (
              <View style={[styles.flex, { paddingHorizontal: layout.padding, paddingTop: 18 }]}>
                {heading}
                <ScrollView
                  contentContainerStyle={styles.formScrollContent}
                  keyboardDismissMode="interactive"
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  <View style={styles.formCard}>
                    <Text style={styles.formTitle}>New customer</Text>

                    <View>
                      <Text
                        style={{ color: "#263951", fontSize: 13, fontWeight: "600", marginBottom: 6 }}
                      >
                        Company name *
                      </Text>
                      <TextInput
                        accessibilityLabel="Company name *"
                        autoCapitalize="words"
                        onChangeText={setCompanyName}
                        placeholder="Company name *"
                        placeholderTextColor="#637188"
                        returnKeyType="next"
                        onSubmitEditing={() => contactRef.current?.focus()}
                        style={styles.input}
                        value={companyName}
                      />
                    </View>

                    <View>
                      <Text
                        style={{ color: "#263951", fontSize: 13, fontWeight: "600", marginBottom: 6 }}
                      >
                        Contact name
                      </Text>
                      <TextInput
                        accessibilityLabel="Contact name"
                        ref={contactRef}
                        onSubmitEditing={() => emailRef.current?.focus()}
                        autoCapitalize="words"
                        onChangeText={setContactName}
                        placeholder="Contact name"
                        placeholderTextColor="#637188"
                        returnKeyType="next"
                        style={styles.input}
                        value={contactName}
                      />
                    </View>

                    <View>
                      <Text
                        style={{ color: "#263951", fontSize: 13, fontWeight: "600", marginBottom: 6 }}
                      >
                        Email address
                      </Text>
                      <TextInput
                        accessibilityLabel="Email address"
                        ref={emailRef}
                        onSubmitEditing={() => phoneRef.current?.focus()}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="email-address"
                        onChangeText={setEmail}
                        placeholder="Email address"
                        placeholderTextColor="#637188"
                        returnKeyType="next"
                        style={styles.input}
                        value={email}
                      />
                    </View>

                    <View>
                      <Text
                        style={{ color: "#263951", fontSize: 13, fontWeight: "600", marginBottom: 6 }}
                      >
                        Phone number
                      </Text>
                      <TextInput
                        accessibilityLabel="Phone number"
                        ref={phoneRef}
                        onSubmitEditing={Keyboard.dismiss}
                        keyboardType="phone-pad"
                        onChangeText={setPhone}
                        placeholder="Phone number"
                        placeholderTextColor="#637188"
                        returnKeyType="done"
                        style={styles.input}
                        value={phone}
                      />
                    </View>

                    <View style={[styles.addressRow, width < 400 && { flexWrap: "wrap" }]}>
                      <TextInput
                        accessibilityLabel="City"
                        autoCapitalize="words"
                        onChangeText={setCity}
                        placeholder="City"
                        placeholderTextColor="#637188"
                        style={[styles.input, styles.cityInput, width < 400 && { flexBasis: "100%" }]}
                        value={city}
                      />

                      <TextInput
                        accessibilityLabel="State"
                        autoCapitalize="characters"
                        maxLength={2}
                        onChangeText={setState}
                        placeholder="State"
                        placeholderTextColor="#637188"
                        style={[styles.input, styles.stateInput]}
                        value={state}
                      />

                      <TextInput
                        accessibilityLabel="ZIP"
                        keyboardType="number-pad"
                        maxLength={10}
                        onChangeText={setPostalCode}
                        placeholder="ZIP"
                        placeholderTextColor="#637188"
                        style={[styles.input, styles.postalCodeInput]}
                        value={postalCode}
                      />
                    </View>

                    <View>
                      <Text
                        style={{ color: "#263951", fontSize: 13, fontWeight: "600", marginBottom: 6 }}
                      >
                        Customer notes
                      </Text>
                      <TextInput
                        accessibilityLabel="Customer notes"
                        blurOnSubmit={false}
                        multiline
                        onChangeText={setNotes}
                        placeholder="Customer notes"
                        placeholderTextColor="#637188"
                        scrollEnabled
                        style={[styles.input, styles.notesInput]}
                        textAlignVertical="top"
                        value={notes}
                      />
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      disabled={isSaving}
                      onPress={() => {
                        Keyboard.dismiss();
                        void saveCustomer();
                      }}
                      style={({ pressed }) => [
                        styles.saveButton,
                        pressed && styles.buttonPressed,
                        isSaving && styles.buttonDisabled,
                      ]}
                    >
                      {isSaving ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.saveButtonText}>Save Customer</Text>
                      )}
                    </Pressable>
                  </View>
                </ScrollView>
                {isKeyboardVisible && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Done editing customer"
                    onPress={Keyboard.dismiss}
                    style={styles.done}
                  >
                    <Text style={styles.activeText}>Done</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <>
                <FlatList
                  ref={list}
                  key={layout.columns}
                  numColumns={layout.columns}
                  style={styles.flex}
                  contentContainerStyle={{
                    paddingHorizontal: layout.padding - layout.gap / 2,
                    paddingTop: layout.sidebar ? 44 : 20,
                    paddingBottom: 30,
                  }}
                  data={isLoading ? [] : customers}
                  keyExtractor={(item) => String(item.id)}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  refreshControl={
                    <RefreshControl
                      refreshing={isRefreshing}
                      tintColor={blue}
                      onRefresh={() => {
                        setIsRefreshing(true);
                        void loadCustomers(false);
                      }}
                    />
                  }
                  renderItem={renderCustomer}
                  ListHeaderComponent={
                    <View style={{ paddingHorizontal: layout.gap / 2 }}>{header}</View>
                  }
                  ListEmptyComponent={
                    <View style={styles.empty}>
                      {isLoading ? (
                        <ActivityIndicator color={blue} accessibilityLabel="Loading customers" />
                      ) : (
                        <>
                          <Text style={styles.emptyTitle}>
                            {archived ? "No archived customers" : "No customers found"}
                          </Text>
                          <Text style={styles.emptyDescription}>
                            {searchText.trim()
                              ? "Try another name or clear your search."
                              : archived
                                ? "Archived customers will appear here."
                                : "Choose Add customer to get started."}
                          </Text>
                        </>
                      )}
                    </View>
                  }
                  ListFooterComponent={
                    layout.sidebar ? null : (
                      <Text style={styles.version}>
                        Version {Constants.expoConfig?.version || "2.0.1"}
                      </Text>
                    )
                  }
                />
                {selectedCustomer && !isLoading && (
                  <ScrollView
                    style={styles.bottomArea}
                    contentContainerStyle={{ padding: 14 }}
                    keyboardShouldPersistTaps="handled"
                  >
                    <View style={styles.selectedCustomerRow}>
                      <View style={styles.selectedCustomerTextArea}>
                        <Text style={styles.selectedCustomerLabel}>
                          {customerView === "archived" ? "ARCHIVED CUSTOMER" : "SELECTED CUSTOMER"}
                        </Text>
                        <Text numberOfLines={2} style={styles.selectedCustomerName}>
                          {selectedCustomer.company_name}
                        </Text>
                      </View>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Clear selected customer"
                        onPress={() => setSelectedCustomerId(null)}
                        style={({ pressed }) => [
                          styles.clearSelectionButton,
                          pressed && styles.buttonPressed,
                        ]}
                      >
                        <Text style={styles.clearSelectionButtonText}>Clear</Text>
                      </Pressable>
                    </View>

                    {customerView === "active" ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={startWalkthrough}
                        style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
                      >
                        <Text style={styles.primaryButtonText}>Start Walkthrough</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isUpdatingCustomer}
                        onPress={confirmRestoreCustomer}
                        style={({ pressed }) => [
                          styles.restoreButton,
                          pressed && styles.buttonPressed,
                          isUpdatingCustomer && styles.buttonDisabled,
                        ]}
                      >
                        {isUpdatingCustomer ? (
                          <ActivityIndicator color="#BFDBFE" />
                        ) : (
                          <Text style={styles.restoreButtonText}>Restore Customer</Text>
                        )}
                      </Pressable>
                    )}

                    <View style={styles.customerActionRow}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={viewDashboard}
                        style={({ pressed }) => [
                          styles.compactActionButton,
                          pressed && styles.buttonPressed,
                        ]}
                      >
                        <Text style={styles.compactActionButtonText}>Dashboard</Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        onPress={viewHistory}
                        style={({ pressed }) => [
                          styles.compactActionButton,
                          pressed && styles.buttonPressed,
                        ]}
                      >
                        <Text style={styles.compactActionButtonText}>History</Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        onPress={editCustomer}
                        style={({ pressed }) => [
                          styles.compactActionButton,

                          pressed && styles.buttonPressed,
                        ]}
                      >
                        <Text style={styles.compactActionButtonText}>
                          {customerView === "archived" ? "Manage" : "Edit"}
                        </Text>
                      </Pressable>
                    </View>
                  </ScrollView>
                )}
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const blue = "#0955D8";
const navy = "#0A1B35";
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: navy },
  flex: { flex: 1 },
  canvas: { flex: 1, minWidth: 0, backgroundColor: "#F5F8FC" },
  content: { flex: 1, width: "100%", maxWidth: 1320, alignSelf: "center" },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
    marginBottom: 16,
  },
  sectionTitle: { color: "#0B1424", fontSize: 40, fontWeight: "800", letterSpacing: -1 },
  addCustomerButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 45,
    paddingHorizontal: 15,
    paddingVertical: 8,
    backgroundColor: blue,
    borderRadius: 9,
  },
  addCustomerButtonText: { color: "white", fontSize: 16, fontWeight: "700" },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 28,
    borderBottomWidth: 1,
    borderColor: "#CAD5E4",
    paddingBottom: 10,
  },
  stacked: {
    flexDirection: "column",
    alignItems: "stretch",
    borderBottomWidth: 0,
    paddingBottom: 0,
    marginBottom: 18,
  },
  tabs: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  tab: {
    minHeight: 46,
    paddingHorizontal: 13,
    justifyContent: "center",
    borderBottomWidth: 3,
    borderColor: "transparent",
  },
  activeTab: { borderColor: blue },
  tabText: { color: "#51627B", fontSize: 17, fontWeight: "600" },
  activeText: { color: blue, fontWeight: "700" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#A2AFC0",
    borderRadius: 9,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    paddingRight: 6,
    fontSize: 16,
    color: navy,
    minHeight: 44,
  },
  iconButton: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  card: {
    flexGrow: 1,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#D3DDEB",
    borderRadius: 14,
    boxShadow: "0px 4px 12px rgba(12,34,65,0.09)",
    overflow: "hidden",
  },
  selected: { borderColor: blue },
  caption: {
    flexGrow: 1,
    minHeight: 61,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: navy,
    gap: 9,
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
  compactCaption: { minHeight: 55, paddingVertical: 9, paddingHorizontal: 10, gap: 4 },
  company: { color: "white", fontWeight: "700", letterSpacing: -0.25 },
  demo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 10,
    marginBottom: 16,
    backgroundColor: "#E6F0FF",
  },
  demoText: { flex: 1, fontWeight: "600", color: "#164CA5" },
  empty: { padding: 28, alignItems: "center", gap: 10 },
  emptyTitle: { fontSize: 19, fontWeight: "700", color: navy },
  emptyDescription: { color: "#475974", textAlign: "center" },
  version: { textAlign: "center", color: "#53657C", fontSize: 12, marginTop: 10 },
  done: { alignSelf: "flex-end", padding: 15 },
  formScrollContent: { paddingBottom: 125 },
  formCard: {
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
    backgroundColor: "white",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#D2DEEB",
    padding: 18,
  },
  formTitle: { color: navy, fontSize: 21, fontWeight: "700", marginBottom: 18 },
  input: {
    minWidth: 0,
    minHeight: 48,
    borderRadius: 9,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#A2AFC0",
    color: navy,
    fontSize: 16,
    paddingHorizontal: 12,
    marginBottom: 13,
  },
  addressRow: { flexDirection: "row" },
  cityInput: { flex: 1, marginRight: 8 },
  stateInput: { width: 78, marginRight: 8 },
  postalCodeInput: { width: 92 },
  notesInput: { minHeight: 108, paddingVertical: 12 },
  saveButton: {
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: blue,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonText: { color: "white", fontSize: 16, fontWeight: "700" },
  bottomArea: { maxHeight: "45%", flexGrow: 0, backgroundColor: navy },
  selectedCustomerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  selectedCustomerTextArea: { flex: 1 },
  selectedCustomerLabel: { fontSize: 12, color: "#AFC5E0" },
  selectedCustomerName: { fontSize: 17, fontWeight: "700", color: "white" },
  clearSelectionButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  clearSelectionButtonText: { color: "white" },
  primaryButton: {
    minHeight: 46,
    borderRadius: 9,
    backgroundColor: blue,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: { color: "white", fontWeight: "700", fontSize: 16 },
  restoreButton: {
    minHeight: 46,
    borderRadius: 9,
    backgroundColor: blue,
    alignItems: "center",
    justifyContent: "center",
  },
  restoreButtonText: { color: "white", fontWeight: "700", fontSize: 16 },
  customerActionRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  compactActionButton: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9,
    backgroundColor: "#1B3659",
  },

  compactActionButtonText: { color: "white", fontWeight: "600" },
  buttonPressed: { opacity: 0.78 },
  buttonDisabled: { opacity: 0.45 },
});
