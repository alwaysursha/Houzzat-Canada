/**
 * Stage 4.3A & 4.3B — Native Agent Leads Screen.
 *
 * Visually restored to match the original HouzzatPRO Leads CRM layout:
 * - Top search bar with clean icon and clear action
 * - Real LeadStatus filter chips with original Houzzat pipeline pill colors:
 *   - NEW_LEAD (Red #E11D48 / #FEF2F2)
 *   - ATTEMPTED_CONTACT (Orange #EA580C / #FFF7ED)
 *   - CONTACTED (Green #16A34A / #F0FDF4)
 *   - APPT_SET / APPT_MET (Slate #64748B / #F8FAFC)
 *   - ACTIVE_CLIENT (Teal #0F766E / #F0FDFA)
 *   - PENDING_CLIENT (Dark Slate #475569 / #F1F5F9)
 *   - PAST_CLIENT (Gray #94A3B8 / #F8FAFC)
 * - Lead Card design matching original CRM:
 *   - Contact Name + Status pill
 *   - Intent badge (BUYER / SELLER) & Source
 *   - Email / Phone contact details
 *   - Assigned Agent badge & Hotness score flame
 *   - Relative timestamp
 * - Real V2 backend data, server-side pagination, search, caching, pull-to-refresh
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { MobileApiClient, mobileApiClient } from "../api/client";
import {
  leadsForPresence,
  missingFocusIds,
  type LeadPresence,
} from "../lib/launchpad-desk";
import { ensureLeadSummary } from "../lib/lead-contact-cache";
import { PIPELINE_STAGES, groupLeadsByStatus, mergeLeadPages } from "../lib/lead-list-paging";
import { contactTelHref } from "../lib/contact-e164";
import {
  DIALER_STAYED_FOREGROUND_MS,
  callOutcomeRequestId,
  cancelCallOutcomeFlow,
  createCallOutcomeRequestId,
  noteCallOutcomeAppState,
  noteDialerHandedOff,
  openCallOutcomeIfReturned,
  settleForegroundFallback,
  startCallOutcomeFlow,
  type CallOutcomeFlow,
} from "../lib/call-outcome-session";
import { AddLeadSheet } from "../components/AddLeadSheet";
import { CallOutcomeSheet } from "../components/CallOutcomeSheet";
import { readDuplicateLead, welcomeEmailNotice } from "../lib/add-lead-submit";
import { listEngagementCounts, queueContactEditor, readVerificationLabels, type VerificationAction, type VerificationChannel } from "../lib/crm-native";
import { VerificationActionSheet, VerificationTag } from "../components/VerificationTag";
import { setPlayUpdateBusy } from "../lib/play-app-update";
import { dialerBlocksPlayUpdate } from "../lib/play-app-update-policy";
import { ContactChatIcon, ContactMailIcon, ContactPhoneIcon } from "../components/ContactActionIcons";
import { formatPhoneDisplay } from "../lib/phone-display";
import { LeadAccountVerifyMenu } from "../components/LeadAccountVerifyMenu";
import {
  leadCacheStore,
  setLeadCacheStore,
  updateContactVerificationInListCache,
  updateCustomerEmailVerifiedInListCache,
} from "../lib/lead-list-cache";
import { useAuth } from "../state/AuthContext";
import type { LeadProfileTab } from "../navigation/types";
import type { BackendEnvelope, LeadsResponseData, MobileLeadSummary, LeadStatus } from "../types/api";
import { LeadDetailScreen } from "./LeadDetailScreen";

type LeadViewFilter = "all" | "mine" | "pond";
type LeadSortKey =
  | "lastLogin"
  | "updated"
  | "created"
  | "score"
  | "name"
  | "status";

const VIEW_FILTERS: Array<{ id: LeadViewFilter; label: string }> = [
  { id: "mine", label: "My leads" },
  { id: "pond", label: "Pond" },
  { id: "all", label: "All team" },
];

const SORT_OPTIONS: Array<{ id: LeadSortKey; label: string }> = [
  { id: "name", label: "Name" },
  { id: "status", label: "Pipeline" },
  { id: "created", label: "Registered" },
  { id: "lastLogin", label: "Last Login" },
  { id: "updated", label: "Last Touch" },
  { id: "score", label: "Score" },
];

/**
 * Lead row tap opens Lead Detail.
 * Prefer parent-controlled overlay (AgentShell / CommandCentreShell) so the
 * white web-mobile modal chrome covers the shell — matching LeadQuickPopup.
 * Falls back to inline detail when used without onSelectLead.
 */

const STATUS_FILTERS: { key: LeadStatus | "ALL"; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "NEW_LEAD", label: "New Leads" },
  { key: "ATTEMPTED_CONTACT", label: "Attempted" },
  { key: "CONTACTED", label: "Contacted" },
  { key: "APPT_SET", label: "Appt Set" },
  { key: "APPT_MET", label: "Appt Met" },
  { key: "ACTIVE_CLIENT", label: "Active" },
  { key: "PENDING_CLIENT", label: "Pending" },
  { key: "PAST_CLIENT", label: "Past" },
  { key: "UNSUBSCRIBED", label: "Unsubscribed" },
];

function getStatusStyle(status: LeadStatus) {
  switch (status) {
    case "NEW_LEAD":
      return { bg: "#FEF2F2", text: "#B91C1C", border: "#FCA5A5", label: "NEW LEAD" };
    case "ATTEMPTED_CONTACT":
      return { bg: "#FFF7ED", text: "#C2410C", border: "#FDBA74", label: "ATTEMPTED" };
    case "CONTACTED":
      return { bg: "#F0FDF4", text: "#15803D", border: "#86EFAC", label: "CONTACTED" };
    case "APPT_SET":
      return { bg: "#F8FAFC", text: "#475569", border: "#CBD5E1", label: "APPT SET" };
    case "APPT_MET":
      return { bg: "#F8FAFC", text: "#475569", border: "#CBD5E1", label: "APPT MET" };
    case "ACTIVE_CLIENT":
      return { bg: "#F0FDFA", text: "#0F766E", border: "#99F6E4", label: "ACTIVE" };
    case "PENDING_CLIENT":
      return { bg: "#F1F5F9", text: "#334155", border: "#CBD5E1", label: "PENDING" };
    case "PAST_CLIENT":
      return { bg: "#F8FAFC", text: "#94A3B8", border: "#E2E8F0", label: "PAST" };
    case "UNSUBSCRIBED":
      return { bg: "#F1F5F9", text: "#334155", border: "#94A3B8", label: "UNSUBSCRIBED" };
    default:
      return { bg: "#F8FAFC", text: "#475569", border: "#CBD5E1", label: status };
  }
}

function formatSource(source: string): string {
  switch (source) {
    case "PROPERTY_INQUIRY":
      return "Inquiry";
    case "SHOWING_REQUEST":
      return "Showing";
    case "HOME_VALUATION":
      return "Valuation";
    case "BUYER_SESSION":
      return "Buyer Session";
    case "SAVED_SEARCH":
      return "Saved Search";
    case "SIGNUP":
      return "Signup";
    default:
      return source.replace(/_/g, " ").toLowerCase();
  }
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "Never";
  try {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return "—";
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

    if (diffHours < 1) {
      const diffMins = Math.max(1, Math.floor(diffMs / (1000 * 60)));
      return `${diffMins}m ago`;
    }
    if (diffHours < 24) {
      return `${diffHours}h ago`;
    }
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) {
      return `${diffDays}d ago`;
    }
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return "—";
  }
}

function engagementValue(
  lead: MobileLeadSummary,
  key: "views" | "saved" | "fav" | "inq",
): string {
  const counts = listEngagementCounts(lead);
  if (!counts) return "0";
  return String(counts[key]);
}

function EngagementMark({
  glyph,
  label,
  value,
  tint,
  onPress,
}: {
  glyph: string;
  label: string;
  value: string;
  tint: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.engageItem}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}`}
    >
      <Text style={[styles.engageGlyph, { color: tint }]}>{glyph}</Text>
      <Text style={[styles.engageValue, { color: tint }]}>{value}</Text>
    </Pressable>
  );
}

function FilterGlyph({ active }: { active: boolean }) {
  const color = active ? "#FFFFFF" : "#1E2A38";
  return (
    <View style={styles.filterGlyph}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={[styles.filterGlyphLine, { backgroundColor: color }]}>
          <View
            style={[
              styles.filterGlyphKnob,
              row === 1 ? styles.filterGlyphKnobRight : styles.filterGlyphKnobLeft,
              { borderColor: color },
            ]}
          />
        </View>
      ))}
    </View>
  );
}

function ListGlyph({ active }: { active: boolean }) {
  const color = active ? "#FFFFFF" : "#64748B";
  return (
    <View style={styles.listGlyph}>
      <View style={[styles.listGlyphLine, { backgroundColor: color }]} />
      <View style={[styles.listGlyphLine, { backgroundColor: color }]} />
      <View style={[styles.listGlyphLine, { backgroundColor: color }]} />
    </View>
  );
}

function BoardGlyph({ active }: { active: boolean }) {
  const color = active ? "#FFFFFF" : "#64748B";
  return (
    <View style={styles.boardGlyph}>
      <View style={[styles.boardGlyphCell, { backgroundColor: color }]} />
      <View style={[styles.boardGlyphCell, { backgroundColor: color }]} />
      <View style={[styles.boardGlyphCell, { backgroundColor: color }]} />
      <View style={[styles.boardGlyphCell, { backgroundColor: color }]} />
    </View>
  );
}

// Lead list cache lives in ../lib/lead-list-cache (shared with LeadDetailScreen).

const FILTER_SHEET_HIDDEN = 720;

type LeadFilterDraft = {
  view: LeadViewFilter;
  sort: LeadSortKey;
  dir: "asc" | "desc";
  status: LeadStatus | "ALL";
  buyer: boolean;
  seller: boolean;
};

function LeadFilterSheet({
  applied,
  active,
  onApply,
}: {
  applied: LeadFilterDraft;
  active: boolean;
  onApply: (next: LeadFilterDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(applied);
  const backdrop = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(FILTER_SHEET_HIDDEN)).current;
  const grantY = useRef(0);

  const openSheet = () => {
    setDraft(applied);
    translateY.setValue(FILTER_SHEET_HIDDEN);
    backdrop.setValue(0);
    setOpen(true);
    requestAnimationFrame(() => {
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 0, duration: 320, useNativeDriver: true }),
      ]).start();
    });
  };

  const closeSheet = () => {
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.timing(translateY, {
        toValue: FILTER_SHEET_HIDDEN,
        duration: 260,
        useNativeDriver: true,
      }),
    ]).start(({ finished }: { finished: boolean }) => {
      if (finished) setOpen(false);
    });
  };

  return (
    <>
      <Pressable
        style={[styles.filterIconBtn, active && styles.filterIconBtnOn]}
        onPress={openSheet}
        accessibilityRole="button"
        accessibilityLabel="Filter and sort"
      >
        <FilterGlyph active={active} />
      </Pressable>
      {open ? (
      <Modal visible animationType="none" transparent onRequestClose={closeSheet}>
        <View style={styles.modalRoot}>
          <Animated.View style={[styles.modalBackdrop, { opacity: backdrop }]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={closeSheet}
              accessibilityRole="button"
              accessibilityLabel="Dismiss filters"
            />
          </Animated.View>
          <Animated.View style={[styles.modalSheet, { transform: [{ translateY }] }]}>
            <View
              style={styles.sheetGrab}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(event: { nativeEvent: { pageY: number } }) => {
                grantY.current = event.nativeEvent.pageY;
              }}
              onResponderMove={(event: { nativeEvent: { pageY: number } }) => {
                const dy = event.nativeEvent.pageY - grantY.current;
                translateY.setValue(dy > 0 ? dy : 0);
              }}
              onResponderRelease={(event: { nativeEvent: { pageY: number } }) => {
                const dy = event.nativeEvent.pageY - grantY.current;
                if (dy > 90) closeSheet();
                else {
                  Animated.timing(translateY, {
                    toValue: 0,
                    duration: 180,
                    useNativeDriver: true,
                  }).start();
                }
              }}
            >
              <View style={styles.modalHandle} />
            </View>
            <View style={styles.sheetTitleRow}>
              <Text style={styles.modalTitle}>Filter & Sort</Text>
              <Pressable onPress={closeSheet} hitSlop={8} accessibilityLabel="Close filters">
                <Text style={styles.sheetClose}>✕</Text>
              </Pressable>
            </View>
            <ScrollView style={styles.sheetScroll} showsVerticalScrollIndicator={false}>
              <Text style={styles.modalSectionLabel}>Sort by</Text>
              <View style={styles.modalOptions}>
                {SORT_OPTIONS.map((opt) => {
                  const selected = draft.sort === opt.id;
                  const arrow = draft.dir === "asc" ? "↑" : "↓";
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[styles.modalOption, selected && styles.sortChipOn]}
                      onPress={() => {
                        if (draft.sort === opt.id) {
                          setDraft((current) => ({
                            ...current,
                            dir: current.dir === "desc" ? "asc" : "desc",
                          }));
                          return;
                        }
                        setDraft((current) => ({
                          ...current,
                          sort: opt.id,
                          dir: opt.id === "name" ? "asc" : "desc",
                        }));
                      }}
                    >
                      <Text style={[styles.modalOptionText, selected && styles.sortChipOnText]}>
                        {opt.label}
                        {selected ? ` ${arrow}` : ""}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.modalSectionLabel}>View</Text>
              <View style={styles.modalOptions}>
                {VIEW_FILTERS.map((opt) => {
                  const selected = draft.view === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[styles.modalOption, selected && styles.modalOptionActive]}
                      onPress={() => setDraft((current) => ({ ...current, view: opt.id }))}
                    >
                      <Text style={[styles.modalOptionText, selected && styles.modalOptionTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.modalSectionLabel}>Stage</Text>
              {PIPELINE_STAGES.map((stage) => {
                const checked = draft.status === stage.status;
                return (
                  <Pressable
                    key={stage.status}
                    style={styles.checkRow}
                    onPress={() =>
                      setDraft((current) => ({
                        ...current,
                        status: current.status === stage.status ? "ALL" : stage.status,
                      }))
                    }
                  >
                    <View style={[styles.checkbox, checked && styles.checkboxOn]}>
                      {checked ? <Text style={styles.checkboxMark}>✓</Text> : null}
                    </View>
                    <Text style={styles.checkLabel}>{stage.label}</Text>
                  </Pressable>
                );
              })}
              <Text style={styles.modalSectionLabel}>Lead type</Text>
              <Pressable
                style={styles.checkRow}
                onPress={() => setDraft((current) => ({ ...current, buyer: !current.buyer }))}
              >
                <View style={[styles.checkbox, draft.buyer && styles.checkboxOn]}>
                  {draft.buyer ? <Text style={styles.checkboxMark}>✓</Text> : null}
                </View>
                <Text style={styles.checkLabel}>Buyer</Text>
              </Pressable>
              <Pressable
                style={styles.checkRow}
                onPress={() => setDraft((current) => ({ ...current, seller: !current.seller }))}
              >
                <View style={[styles.checkbox, draft.seller && styles.checkboxOn]}>
                  {draft.seller ? <Text style={styles.checkboxMark}>✓</Text> : null}
                </View>
                <Text style={styles.checkLabel}>Seller</Text>
              </Pressable>
            </ScrollView>
            <View style={styles.filterFooter}>
              <Pressable
                onPress={() =>
                  setDraft({
                    view: "all",
                    sort: "lastLogin",
                    dir: "desc",
                    status: "ALL",
                    buyer: false,
                    seller: false,
                  })
                }
                hitSlop={8}
              >
                <Text style={styles.clearAllText}>Clear all</Text>
              </Pressable>
              <TouchableOpacity
                style={styles.applyBtn}
                onPress={() => {
                  onApply(draft);
                  closeSheet();
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.applyBtnText}>Apply filters</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>
      </Modal>
      ) : null}
    </>
  );
}

interface LeadsScreenProps {
  initialStatusFilter?: string;
  initialPresence?: LeadPresence | null;
  focusLeadIds?: string[];
  onPresenceCleared?: () => void;
  selectedLeadId?: string | null;
  /** Called with lead id + ordered list ids for prev/next navigation (web modal parity). */
  onSelectLead?: (leadId: string, leadIds: string[], initialTab?: LeadProfileTab) => void;
  onBackFromDetail?: () => void;
  onPlanViewings?: (leadId: string, leadName?: string, mlsNumbers?: string[]) => void;
  onOpenChat?: (leadId: string, title: string) => void;
  onOpenWebTools?: () => void;
  onOpenFullOnlineList?: () => void;
  reloadToken?: number;
}

export function LeadsScreen({
  initialStatusFilter,
  initialPresence = null,
  focusLeadIds = [],
  onPresenceCleared,
  selectedLeadId: controlledLeadId,
  onSelectLead,
  onBackFromDetail,
  onPlanViewings,
  reloadToken = 0,
}: LeadsScreenProps) {
  const { activeWorkspace } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [internalSelectedLeadId, setInternalSelectedLeadId] = useState<string | null>(null);
  const activeLeadId = controlledLeadId !== undefined ? controlledLeadId : internalSelectedLeadId;

  const [leads, setLeads] = useState<MobileLeadSummary[]>(() => {
    if (leadCacheStore && leadCacheStore.workspaceId === workspaceId) {
      return leadCacheStore.leads;
    }
    return [];
  });

  const [totalCount, setTotalCount] = useState<number | null>(() => {
    if (leadCacheStore && leadCacheStore.workspaceId === workspaceId) {
      return leadCacheStore.totalCount;
    }
    return null;
  });

  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return !(leadCacheStore && leadCacheStore.workspaceId === workspaceId);
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedStatus, setSelectedStatus] = useState<LeadStatus | "ALL">(() => {
    if (initialStatusFilter && (initialStatusFilter as any) !== "ALL") {
      return initialStatusFilter as LeadStatus;
    }
    return "ALL";
  });

  const [viewFilter, setViewFilter] = useState<LeadViewFilter>("all");
  const [sortKey, setSortKey] = useState<LeadSortKey>("lastLogin");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [massOpen, setMassOpen] = useState(false);
  const [massBusy, setMassBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [layout, setLayout] = useState<"list" | "board">("list");
  const [boardHeight, setBoardHeight] = useState(0);
  const [buyerOnly, setBuyerOnly] = useState(false);
  const [sellerOnly, setSellerOnly] = useState(false);
  const [inlineTab, setInlineTab] = useState<LeadProfileTab | undefined>(undefined);
  const [addOpen, setAddOpen] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<{
    leadId: string;
    channel: VerificationChannel;
  } | null>(null);
  const [verifyReason, setVerifyReason] = useState("");
  const [verifySaving, setVerifySaving] = useState(false);
  const [addSaving, setAddSaving] = useState(false);
  const callFlowRef = useRef<CallOutcomeFlow>({ status: "idle" });
  const [callFlow, setCallFlow] = useState<CallOutcomeFlow>({ status: "idle" });

  useEffect(() => {
    setPlayUpdateBusy("add-lead", addOpen || addSaving);
    return () => setPlayUpdateBusy("add-lead", false);
  }, [addOpen, addSaving]);
  useEffect(() => {
    setPlayUpdateBusy("dialer-leads", dialerBlocksPlayUpdate(callFlow.status));
    return () => setPlayUpdateBusy("dialer-leads", false);
  }, [callFlow.status]);
  const [callTarget, setCallTarget] = useState<{
    leadId: string;
    name: string;
    phone: string;
  } | null>(null);
  const dialerSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leadsRef = useRef(leads);
  const pageRef = useRef(page);
  leadsRef.current = leads;
  pageRef.current = page;
  const [presence, setPresence] = useState<LeadPresence | null>(initialPresence);
  const [focusIds, setFocusIds] = useState<string[]>(focusLeadIds);
  const [extraLeads, setExtraLeads] = useState<MobileLeadSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const focusKey = focusLeadIds.join("\n");

  // Launchpad / CALL NEW / VIEW CRM can re-enter Leads with a new filter.
  useEffect(() => {
    if (!initialStatusFilter) return;
    if (initialStatusFilter === "ALL") {
      setSelectedStatus("ALL");
      return;
    }
    setSelectedStatus(initialStatusFilter as LeadStatus);
  }, [initialStatusFilter]);

  useEffect(() => {
    setPresence(initialPresence);
    setFocusIds(focusLeadIds);
    setExtraLeads([]);
    if (initialPresence) setSelectedStatus("ALL");
  }, [initialPresence, focusKey, focusLeadIds]);

  // Debounce search query changes
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // After Lead Detail closes, rehydrate list from cache (status patches applied there).
  useEffect(() => {
    if (controlledLeadId !== null && controlledLeadId !== undefined) return;
    if (leadCacheStore && leadCacheStore.workspaceId === workspaceId) {
      setLeads(leadCacheStore.leads);
      setTotalCount(leadCacheStore.totalCount);
    }
  }, [controlledLeadId, workspaceId]);

  const fetchLeads = useCallback(
    async (mode: "replace" | "more" | "pull" = "replace") => {
      const append = mode === "more";
      const nextPage = append ? pageRef.current + 1 : 1;
      if (mode === "pull") setIsRefreshing(true);
      else if (append) setLoadingMore(true);
      else if (!leadCacheStore || leadCacheStore.workspaceId !== workspaceId) {
        setIsLoading(true);
      }
      setError(null);

      try {
        const requestSort =
          presence === "hot" ? "updated" : presence === "online" ? "lastLogin" : sortKey;
        const requestDir = presence ? "desc" : sortDir;
        const limit = presence ? 100 : 50;
        const lastPage = presence === "online" ? 5 : nextPage;
        let combined: MobileLeadSummary[] = append ? leadsRef.current : [];
        let nextHasMore = false;
        let count = 0;
        for (let pageIndex = presence === "online" ? 1 : nextPage; pageIndex <= lastPage; pageIndex += 1) {
          const queryParts = [
            `limit=${limit}`,
            `page=${pageIndex}`,
            `sort=${encodeURIComponent(requestSort)}`,
            `dir=${requestDir}`,
            `view=${encodeURIComponent(viewFilter)}`,
          ];
          if (selectedStatus !== "ALL") {
            queryParts.push(`status=${encodeURIComponent(selectedStatus)}`);
          }
          if (debouncedSearch.length > 0) {
            queryParts.push(`q=${encodeURIComponent(debouncedSearch)}`);
          }
          const res = await mobileApiClient.get<BackendEnvelope<LeadsResponseData>>(
            `/leads?${queryParts.join("&")}`,
            { cache: mode === "pull" || reloadToken !== 0 ? "reload" : "default" },
          );
          if (!mobileApiClient.workspaceStill(workspaceId ?? "")) return;
          if (!res.ok) {
            if (res.message === MobileApiClient.staleSessionMessage) return;
            setError(res.message || "Failed to load leads from workspace");
            return;
          }
          const envelope = res.data as { data?: LeadsResponseData } | LeadsResponseData;
          const data: LeadsResponseData =
            envelope && "data" in envelope && envelope.data
              ? envelope.data
              : (envelope as LeadsResponseData);
          const fetchedLeads = data?.leads || [];
          combined = mergeLeadPages(combined, fetchedLeads);
          count = data?.pagination?.totalCount ?? combined.length;
          nextHasMore = Boolean(data?.pagination?.hasMore);
          if (!nextHasMore) break;
        }
        setLeads(combined);
        setTotalCount(count);
        setHasMore(presence === "online" ? false : nextHasMore);
        setPage(presence === "online" ? 1 : nextPage);
        if (
          workspaceId &&
          !append &&
          selectedStatus === "ALL" &&
          debouncedSearch === "" &&
          viewFilter === "all" &&
          sortKey === "lastLogin" &&
          sortDir === "desc" &&
          !presence
        ) {
          setLeadCacheStore({
            workspaceId,
            leads: combined,
            totalCount: count,
            timestamp: Date.now(),
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Network error loading leads";
        setError(msg);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
        setLoadingMore(false);
      }
    },
    [
      workspaceId,
      selectedStatus,
      debouncedSearch,
      viewFilter,
      sortKey,
      sortDir,
      presence,
      reloadToken,
    ],
  );

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    if (!presence || !workspaceId) return;
    const missing = missingFocusIds([...leads, ...extraLeads], focusIds);
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(missing.map((id) => ensureLeadSummary(workspaceId, id))).then((rows) => {
      if (cancelled) return;
      const found = rows.filter((row): row is MobileLeadSummary => row !== null);
      if (found.length === 0) return;
      setExtraLeads((current) => {
        const seen = new Set(current.map((row) => row.id));
        const next = [...current];
        for (const row of found) {
          if (seen.has(row.id)) continue;
          next.push(presence === "online" ? { ...row, isOnline: true } : row);
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [presence, workspaceId, focusIds, leads, extraLeads]);

  const visibleLeads = useMemo(
    () => leadsForPresence([...leads, ...extraLeads], presence, focusIds),
    [leads, extraLeads, presence, focusIds],
  );
  const displayedLeads = useMemo(
    () =>
      visibleLeads.filter((lead) => {
        const buyer = lead.customer?.isBuyer ?? lead.intent === "BUYER";
        const seller = lead.customer?.isSeller ?? lead.intent === "SELLER";
        if (buyerOnly && sellerOnly) return buyer || seller;
        if (buyerOnly) return Boolean(buyer);
        if (sellerOnly) return Boolean(seller);
        return true;
      }),
    [visibleLeads, buyerOnly, sellerOnly],
  );
  const boardColumns = useMemo(
    () => groupLeadsByStatus(displayedLeads),
    [displayedLeads],
  );
  const allDisplayedSelected =
    displayedLeads.length > 0 &&
    displayedLeads.every((lead) => selectedIds.includes(lead.id));

  const handleRefresh = () => {
    void fetchLeads("pull");
  };

  const toggleLeadSelected = (leadId: string) => {
    setSelectedIds((current) =>
      current.includes(leadId)
        ? current.filter((id) => id !== leadId)
        : [...current, leadId],
    );
  };

  const toggleSelectAll = () => {
    setSelectedIds((current) => {
      const visibleIds = displayedLeads.map((lead) => lead.id);
      const everyVisible =
        visibleIds.length > 0 && visibleIds.every((id) => current.includes(id));
      if (everyVisible) {
        const visible = new Set(visibleIds);
        return current.filter((id) => !visible.has(id));
      }
      const next = new Set(current);
      for (const id of visibleIds) next.add(id);
      return [...next];
    });
  };

  const applyMassStatus = async (status: LeadStatus) => {
    const ids = selectedIds.filter((id) =>
      displayedLeads.some((lead) => lead.id === id),
    );
    if (ids.length === 0 || massBusy) return;
    setMassBusy(true);
    setError(null);
    for (const leadId of ids) {
      const res = await mobileApiClient.patch(
        `/leads/${encodeURIComponent(leadId)}/status`,
        { status },
      );
      if (!res.ok) {
        setMassBusy(false);
        setError(res.message || "Could not change the stage");
        return;
      }
      setLeads((current) =>
        current.map((lead) => (lead.id === leadId ? { ...lead, status } : lead)),
      );
    }
    setMassBusy(false);
    setMassOpen(false);
    setSelectedIds([]);
  };

  const handleSelectLead = (leadId: string) => {
    openLeadSurface(leadId);
  };

  const handleBackFromDetail = () => {
    if (onBackFromDetail) {
      onBackFromDetail();
      return;
    }
    setInternalSelectedLeadId(null);
  };

  // Parent-controlled: list stays mounted under shell overlay (preserves scroll/filter).
  const showInlineDetail = !onSelectLead && Boolean(activeLeadId);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (viewFilter !== "all") n += 1;
    if (sortKey !== "lastLogin" || sortDir !== "desc") n += 1;
    if (selectedStatus !== "ALL") n += 1;
    if (buyerOnly) n += 1;
    if (sellerOnly) n += 1;
    return n;
  }, [viewFilter, sortKey, sortDir, selectedStatus, buyerOnly, sellerOnly]);

  const sortLabel =
    SORT_OPTIONS.find((o) => o.id === sortKey)?.label ?? "Last Login";
  const viewLabel =
    VIEW_FILTERS.find((o) => o.id === viewFilter)?.label ?? "All team";

  const commitCallFlow = useCallback((next: CallOutcomeFlow) => {
    callFlowRef.current = next;
    setCallFlow(next);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        if (dialerSettleTimer.current) {
          clearTimeout(dialerSettleTimer.current);
          dialerSettleTimer.current = null;
        }
      }
      commitCallFlow(noteCallOutcomeAppState(callFlowRef.current, next));
      if (callFlowRef.current.status !== "pending_return" && dialerSettleTimer.current) {
        clearTimeout(dialerSettleTimer.current);
        dialerSettleTimer.current = null;
      }
    });
    return () => {
      sub.remove();
      if (dialerSettleTimer.current) clearTimeout(dialerSettleTimer.current);
    };
  }, [commitCallFlow]);

  const placeLeadCall = (item: MobileLeadSummary, name: string) => {
    const href = contactTelHref(item.customer?.phone, item.customer?.phoneE164);
    if (!href) {
      Alert.alert("Call unavailable", "This lead has no phone number.");
      return;
    }
    if (callFlowRef.current.status !== "idle") return;
    const requestId = createCallOutcomeRequestId();
    setCallTarget({
      leadId: item.id,
      name,
      phone: item.customer?.phone?.trim() || "",
    });
    commitCallFlow(startCallOutcomeFlow(requestId));
    void (async () => {
      try {
        const supported = await Linking.canOpenURL(href);
        if (!supported) {
          commitCallFlow(cancelCallOutcomeFlow());
          Alert.alert("Call unavailable", "No compatible app is available on this device.");
          return;
        }
        await Linking.openURL(href);
        const handed = openCallOutcomeIfReturned(
          noteDialerHandedOff(callFlowRef.current),
          AppState.currentState,
        );
        commitCallFlow(handed);
        if (
          handed.status === "pending_return" &&
          handed.handedOff &&
          !handed.leftApp &&
          AppState.currentState === "active"
        ) {
          if (dialerSettleTimer.current) clearTimeout(dialerSettleTimer.current);
          dialerSettleTimer.current = setTimeout(() => {
            dialerSettleTimer.current = null;
            commitCallFlow(
              settleForegroundFallback(
                callFlowRef.current,
                requestId,
                AppState.currentState,
              ),
            );
          }, DIALER_STAYED_FOREGROUND_MS);
        }
      } catch {
        commitCallFlow(cancelCallOutcomeFlow());
        Alert.alert("Call unavailable", "Could not open the phone dialer.");
      }
    })();
  };

  const applyListVerification = async (action: VerificationAction) => {
    if (!verifyTarget || verifySaving) return;
    setVerifySaving(true);
    try {
      const res = await mobileApiClient.post(
        `/leads/${encodeURIComponent(verifyTarget.leadId)}/verify-contact`,
        {
          channel: verifyTarget.channel,
          action,
          ...(action === "invalid" && verifyReason.trim()
            ? { reason: verifyReason.trim() }
            : {}),
        },
      );
      if (!res.ok) {
        Alert.alert("Verification failed", res.message || "Could not update verification.");
        return;
      }
      const labels = readVerificationLabels(res.data);
      if (!labels) {
        void fetchLeads("pull");
        setVerifyTarget(null);
        setVerifyReason("");
        return;
      }
      const leadId = verifyTarget.leadId;
      updateContactVerificationInListCache(workspaceId, leadId, labels);
      setLeads((current) =>
        current.map((lead) =>
          lead.id === leadId && lead.customer
            ? { ...lead, customer: { ...lead.customer, ...labels } }
            : lead,
        ),
      );
      setVerifyTarget(null);
      setVerifyReason("");
    } finally {
      setVerifySaving(false);
    }
  };

  const submitLead = async (body: Record<string, unknown>) => {
    setAddSaving(true);
    try {
      const result = await mobileApiClient.request<{
        leadId?: string;
        message?: string;
        welcomeEmail?: string;
      }>("/leads", { method: "POST", body: JSON.stringify(body) });
      if (!result.ok) {
        const duplicate = readDuplicateLead(result.details);
        if (duplicate) {
          if (duplicate.leadId) {
            const leadId = duplicate.leadId;
            Alert.alert("Lead already exists", duplicate.message, [
              { text: "Stay", style: "cancel" },
              {
                text: "Open lead",
                onPress: () => {
                  setAddOpen(false);
                  openLeadSurface(leadId);
                },
              },
            ]);
          }
          return duplicate.message;
        }
        return result.message || "Could not create lead";
      }
      setAddOpen(false);
      await fetchLeads("pull");
      Alert.alert("Lead created", welcomeEmailNotice(result.data.welcomeEmail));
      if (result.data.leadId) openLeadSurface(result.data.leadId);
      return null;
    } finally {
      setAddSaving(false);
    }
  };

  const openLeadSurface = (leadId: string, surface?: LeadProfileTab) => {
    const leadIds = leads.map((lead) => lead.id);
    if (onSelectLead) {
      onSelectLead(leadId, leadIds, surface);
      return;
    }
    setInlineTab(surface);
    setInternalSelectedLeadId(leadId);
  };

  const renderLeadCard = ({ item }: { item: MobileLeadSummary }) => {
    const statusStyle = getStatusStyle(item.status);
    const customerName = item.customer?.name?.trim() || "Inquiry (No Name)";
    const contactEmail = item.customer?.email;
    const contactPhone = item.customer?.phone;
    const showBuyer =
      item.customer?.isBuyer ?? item.intent === "BUYER";
    const showSeller =
      item.customer?.isSeller ?? item.intent === "SELLER";
    const lastLoginText = item.isOnline
      ? "Online"
      : formatDate(item.lastSeenAt);

    const checked = selectedIds.includes(item.id);
    return (
      <View style={styles.leadCard}>
        <View style={styles.cardSelectRow}>
          <Pressable
            onPress={() => toggleLeadSelected(item.id)}
            hitSlop={8}
            style={[styles.checkbox, checked && styles.checkboxOn]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
          >
            {checked ? <Text style={styles.checkboxMark}>✓</Text> : null}
          </Pressable>
          <View style={styles.cardBody}>
        <Pressable onPress={() => handleSelectLead(item.id)}>
        {/* Top Card Row: Name + Status Pill */}
        <View style={styles.cardTopRow}>
          <View style={styles.nameContainer}>
            <View style={styles.nameWithVerify}>
              <Text style={styles.leadName} numberOfLines={1}>
                {customerName}
              </Text>
              {item.customer ? (
                <LeadAccountVerifyMenu
                  compact
                  leadId={item.id}
                  emailVerified={Boolean(item.customer.emailVerified)}
                  accountCreatedAt={item.customer.createdAt}
                  onVerifiedChange={(verified) => {
                    if (item.customer?.id) {
                      updateCustomerEmailVerifiedInListCache(
                        workspaceId,
                        item.customer.id,
                        verified,
                      );
                    }
                    setLeads((prev) =>
                      prev.map((row) => {
                        if (!row.customer || row.customer.id !== item.customer?.id) {
                          return row;
                        }
                        return {
                          ...row,
                          customer: {
                            ...row.customer,
                            emailVerified: verified,
                          },
                        };
                      }),
                    );
                  }}
                />
              ) : null}
              <View style={styles.scoreBadge}>
                <Text style={styles.scoreText}>🔥 {item.score}</Text>
              </View>
            </View>
            <View style={styles.badgeRow}>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: statusStyle.bg,
                    borderColor: statusStyle.border,
                  },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: statusStyle.text }]}>
                  {statusStyle.label}
                </Text>
              </View>

              {showBuyer ? (
                <View style={[styles.intentBadge, styles.buyerBadge]}>
                  <Text style={[styles.intentBadgeText, styles.buyerBadgeText]}>
                    BUYER
                  </Text>
                </View>
              ) : null}
              {showSeller ? (
                <View style={[styles.intentBadge, styles.sellerBadge]}>
                  <Text style={[styles.intentBadgeText, styles.sellerBadgeText]}>
                    SELLER
                  </Text>
                </View>
              ) : null}

              {item.source ? (
                <Text style={styles.sourceText} numberOfLines={1}>
                  • {formatSource(item.source)}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.loginColumn}>
            {item.isOnline ? (
              <View style={styles.onlinePill}>
                <View style={styles.onlineDot} />
                <Text style={styles.onlineText}>Online</Text>
              </View>
            ) : (
              <Text style={styles.dateText}>Login {lastLoginText}</Text>
            )}
            <Text style={styles.agentUnderLogin} numberOfLines={2}>
              {item.assignedAgent?.name?.trim() || "Pond"}
            </Text>
          </View>
        </View>

        {/* Contact info row — phone first, matching the lead profile */}
        <View style={styles.contactRow}>
          {contactPhone ? (
            <View style={styles.contactItem}>
              <ContactPhoneIcon color="#475569" size={12} />
              <Pressable
                style={styles.contactValuePress}
                onPress={() => {
                  queueContactEditor(item.id, "phone");
                  openLeadSurface(item.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${contactPhone}`}
              >
                <Text style={styles.contactText} numberOfLines={1}>
                  {formatPhoneDisplay(contactPhone)}
                </Text>
              </Pressable>
              <VerificationTag
                label={item.customer?.phoneVerification}
                onPress={() =>
                  setVerifyTarget({ leadId: item.id, channel: "phone" })
                }
              />
            </View>
          ) : null}
          {contactEmail ? (
            <View style={styles.contactItem}>
              <ContactMailIcon color="#475569" size={12} />
              <Pressable
                style={styles.contactValuePress}
                onPress={() => {
                  queueContactEditor(item.id, "email");
                  openLeadSurface(item.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${contactEmail}`}
              >
                <Text style={styles.contactText} numberOfLines={1}>
                  {contactEmail}
                </Text>
              </Pressable>
              <VerificationTag
                label={item.customer?.emailVerification}
                onPress={() =>
                  setVerifyTarget({ leadId: item.id, channel: "email" })
                }
              />
            </View>
          ) : null}
        </View>

        </Pressable>
        <View style={styles.engageRow}>
          <EngagementMark
            glyph="👁"
            label="Views"
            value={engagementValue(item, "views")}
            tint="#059669"
            onPress={() => openLeadSurface(item.id, "engagement")}
          />
          <EngagementMark
            glyph="⌕"
            label="Saved"
            value={engagementValue(item, "saved")}
            tint="#D97706"
            onPress={() => openLeadSurface(item.id, "engagement")}
          />
          <EngagementMark
            glyph="♡"
            label="Fav"
            value={engagementValue(item, "fav")}
            tint="#E11D48"
            onPress={() => openLeadSurface(item.id, "engagement")}
          />
          <EngagementMark
            glyph="?"
            label="Inq"
            value={engagementValue(item, "inq")}
            tint="#334155"
            onPress={() => openLeadSurface(item.id, "engagement")}
          />
        </View>
          </View>
        </View>
        <View style={styles.quickRow}>
          <Pressable
            style={styles.quickBtn}
            onPress={() => placeLeadCall(item, customerName)}
            accessibilityLabel={`Call ${customerName}`}
          >
            <ContactPhoneIcon color="#1E2A38" size={14} />
            <Text style={styles.quickLabel}>Call</Text>
          </Pressable>
          <Pressable
            style={styles.quickBtn}
            onPress={() => openLeadSurface(item.id, "composeEmail")}
            accessibilityLabel={`Email ${customerName}`}
          >
            <ContactMailIcon color="#1E2A38" size={14} />
            <Text style={styles.quickLabel}>Email</Text>
          </Pressable>
          <Pressable
            style={styles.quickBtn}
            onPress={() => openLeadSurface(item.id, "conversations")}
            accessibilityLabel={`Chat with ${customerName}`}
          >
            <ContactChatIcon color="#1E2A38" size={14} />
            <Text style={styles.quickLabel}>Chat</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  if (showInlineDetail && activeLeadId) {
    return (
      <LeadDetailScreen
        leadId={activeLeadId}
        leadIds={leads.map((l) => l.id)}
        onNavigateLead={(id) => setInternalSelectedLeadId(id)}
        onBack={handleBackFromDetail}
        onPlanViewings={onPlanViewings}
        initialTab={inlineTab}
      />
    );
  }

  return (
    <View style={styles.container}>
      {/* Title Count Header */}
      <View style={styles.headerBlock}>
        <View style={styles.titleCountRow}>
          <View style={styles.titleBlock}>
            <Text style={styles.titleText}>Leads</Text>
            <Text style={styles.countText}>
              {presence
                ? `${displayedLeads.length} in this view`
                : buyerOnly || sellerOnly
                  ? `${displayedLeads.length} shown`
                  : totalCount == null
                    ? "Loading leads"
                    : `${totalCount} leads`}
            </Text>
          </View>
          <View style={styles.viewToggle}>
            <Pressable
              style={[styles.viewToggleSide, layout === "list" && styles.viewToggleOn]}
              onPress={() => setLayout("list")}
              accessibilityRole="button"
              accessibilityLabel="List view"
            >
              <ListGlyph active={layout === "list"} />
            </Pressable>
            <Pressable
              style={[styles.viewToggleSide, layout === "board" && styles.viewToggleOn]}
              onPress={() => setLayout("board")}
              accessibilityRole="button"
              accessibilityLabel="Board view"
            >
              <BoardGlyph active={layout === "board"} />
            </Pressable>
          </View>
          <TouchableOpacity
            style={styles.addLeadBtn}
            onPress={() => setAddOpen(true)}
            activeOpacity={0.85}
          >
            <Text style={styles.addLeadBtnText}>+ Add Lead</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.selectBar}>
        <Pressable
          onPress={toggleSelectAll}
          style={styles.selectAllHit}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: allDisplayedSelected }}
        >
          <View style={[styles.checkbox, allDisplayedSelected && styles.checkboxOn]}>
            {allDisplayedSelected ? <Text style={styles.checkboxMark}>✓</Text> : null}
          </View>
          <Text style={styles.selectAllLabel}>
            {selectedIds.length > 0 ? `${selectedIds.length} selected` : "Select all"}
          </Text>
        </Pressable>
        <TouchableOpacity
          style={[
            styles.massBtn,
            selectedIds.length === 0 && styles.massBtnDisabled,
          ]}
          disabled={selectedIds.length === 0}
          onPress={() => setMassOpen(true)}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.massBtnText,
              selectedIds.length === 0 && styles.massBtnTextDisabled,
            ]}
          >
            Mass Actions
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search Header */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search leads by name, email, phone..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchQuery("")} style={styles.clearBtn}>
              <Text style={styles.clearBtnText}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <LeadFilterSheet
          active={activeFilterCount > 0}
          applied={{
            view: viewFilter,
            sort: sortKey,
            dir: sortDir,
            status: selectedStatus,
            buyer: buyerOnly,
            seller: sellerOnly,
          }}
          onApply={(next) => {
            if (presence) onPresenceCleared?.();
            setViewFilter(next.view);
            setSortKey(next.sort);
            setSortDir(next.dir);
            setSelectedStatus(next.status);
            setBuyerOnly(next.buyer);
            setSellerOnly(next.seller);
          }}
        />
      </View>

      {presence ? (
        <View style={styles.presenceBanner}>
          <Text style={styles.presenceText}>
            {presence === "online"
              ? "Online in the latest pages and the launchpad set. Not every online lead in the workspace."
              : "Hot pipeline"}
          </Text>
          <TouchableOpacity
            onPress={() => onPresenceCleared?.()}
            activeOpacity={0.7}
          >
            <Text style={styles.presenceClear}>Clear</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Pipeline status chips — full width; Filters lives on the summary row */}
      <View style={styles.filterScrollContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {STATUS_FILTERS.map((f) => {
            const isSelected = selectedStatus === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[
                  styles.filterChip,
                  isSelected && styles.filterChipActive,
                  f.key === "NEW_LEAD" && isSelected && styles.filterChipRedActive,
                ]}
                onPress={() => {
                  if (presence) onPresenceCleared?.();
                  setSelectedStatus(f.key);
                }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    isSelected && styles.filterChipTextActive,
                  ]}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.sortSummaryRow}>
          <Text style={styles.sortSummaryText} numberOfLines={1}>
            {viewLabel} · Sorted by {sortLabel}
          </Text>
        </View>
      </View>

      {massOpen ? (
      <Modal visible transparent animationType="fade" onRequestClose={() => setMassOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => { if (!massBusy) setMassOpen(false); }} />
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Mass Actions</Text>
            <Text style={styles.massHint}>
              Set the stage for {selectedIds.length} selected lead{selectedIds.length === 1 ? "" : "s"} on this screen.
            </Text>
            {PIPELINE_STAGES.map((stage) => (
              <TouchableOpacity
                key={stage.status}
                style={styles.modalOption}
                disabled={massBusy}
                onPress={() => void applyMassStatus(stage.status)}
              >
                <Text style={styles.modalOptionText}>Set {stage.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={styles.modalDone}
              onPress={() => setMassOpen(false)}
              disabled={massBusy}
            >
              <Text style={styles.modalDoneText}>{massBusy ? "Updating…" : "Cancel"}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      ) : null}

      {/* Body Area */}
      <View
        style={styles.listContainer}
        onLayout={(event: { nativeEvent: { layout: { height: number } } }) => {
          const next = event.nativeEvent.layout.height;
          if (next > 0) {
            setBoardHeight((current) => (current === next ? current : next));
          }
        }}
      >
        {isLoading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color="#0F6B4C" />
            <Text style={styles.loadingText}>Loading workspace leads…</Text>
          </View>
        ) : error ? (
          <View style={styles.centerState}>
            <Text style={styles.errorIcon}>⚠️</Text>
            <Text style={styles.errorTitle}>Unable to load leads</Text>
            <Text style={styles.errorSubtitle}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => fetchLeads()}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : displayedLeads.length === 0 ? (
          <View style={styles.centerState}>
            {debouncedSearch.length > 0 ? (
              <>
                <Text style={styles.emptyIcon}>🔍</Text>
                <Text style={styles.emptyTitle}>No matching leads</Text>
                <Text style={styles.emptySubtitle}>
                  No leads found matching "{debouncedSearch}".
                </Text>
                <TouchableOpacity
                  style={styles.clearFilterBtn}
                  onPress={() => setSearchQuery("")}
                >
                  <Text style={styles.clearFilterBtnText}>Clear Search</Text>
                </TouchableOpacity>
              </>
            ) : presence || selectedStatus !== "ALL" || viewFilter !== "all" || buyerOnly || sellerOnly ? (
              <>
                <Text style={styles.emptyIcon}>📋</Text>
                <Text style={styles.emptyTitle}>
                  {presence === "online"
                    ? "No loaded leads are online"
                    : presence === "hot"
                      ? "No hot leads"
                      : "No leads match filters"}
                </Text>
                <Text style={styles.emptySubtitle}>
                  Try another status, view, or clear filters.
                </Text>
                <TouchableOpacity
                  style={styles.clearFilterBtn}
                  onPress={() => {
                    onPresenceCleared?.();
                    setSelectedStatus("ALL");
                    setViewFilter("all");
                    setSortKey("lastLogin");
                    setSortDir("desc");
                    setBuyerOnly(false);
                    setSellerOnly(false);
                  }}
                >
                  <Text style={styles.clearFilterBtnText}>Reset Filters</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.emptyIcon}>👥</Text>
                <Text style={styles.emptyTitle}>No leads in workspace</Text>
                <Text style={styles.emptySubtitle}>
                  Inbound inquiries and assigned leads will appear here.
                </Text>
              </>
            )}
          </View>
        ) : layout === "board" ? (
          <FlatList
            horizontal
            data={boardColumns}
            keyExtractor={(column) => column.status}
            style={styles.boardList}
            contentContainerStyle={styles.boardRow}
            showsHorizontalScrollIndicator={false}
            initialNumToRender={2}
            maxToRenderPerBatch={1}
            windowSize={3}
            extraData={selectedIds}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={handleRefresh}
                colors={["#0F6B4C"]}
                tintColor="#0F6B4C"
              />
            }
            renderItem={({ item: column }) => (
              <View style={[styles.boardColumn, boardHeight > 0 ? { height: boardHeight } : null]}>
                <Text style={styles.boardTitle}>
                  {column.label} · {column.leads.length}
                </Text>
                <ScrollView
                  style={styles.boardCards}
                  contentContainerStyle={styles.boardCardsContent}
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled
                >
                  {column.leads.map((item: MobileLeadSummary) => (
                    <View key={item.id}>{renderLeadCard({ item })}</View>
                  ))}
                </ScrollView>
              </View>
            )}
          />
        ) : (
          <FlatList
            data={displayedLeads}
            keyExtractor={(item) => item.id}
            renderItem={renderLeadCard}
            extraData={selectedIds}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            windowSize={7}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={handleRefresh}
                colors={["#0F6B4C"]}
                tintColor="#0F6B4C"
              />
            }
            ListFooterComponent={
              hasMore && !presence ? (
                <TouchableOpacity
                  style={styles.retryBtn}
                  onPress={() => void fetchLeads("more")}
                  disabled={loadingMore}
                >
                  <Text style={styles.retryBtnText}>
                    {loadingMore ? "Loading…" : "Load more"}
                  </Text>
                </TouchableOpacity>
              ) : null
            }
          />
        )}
      </View>
      <AddLeadSheet
        visible={addOpen}
        saving={addSaving}
        onClose={() => setAddOpen(false)}
        onSubmit={submitLead}
      />
      <VerificationActionSheet
        visible={verifyTarget != null}
        channel={verifyTarget?.channel ?? null}
        reason={verifyReason}
        saving={verifySaving}
        onChangeReason={setVerifyReason}
        onClose={() => {
          if (!verifySaving) setVerifyTarget(null);
        }}
        onChoose={(action) => void applyListVerification(action)}
      />
      <CallOutcomeSheet
        key={callOutcomeRequestId(callFlow) ?? "closed"}
        visible={callFlow.status === "open" && callTarget != null}
        leadId={callTarget?.leadId ?? ""}
        customerName={callTarget?.name ?? "Lead"}
        phoneLabel={callTarget?.phone ?? ""}
        requestId={callOutcomeRequestId(callFlow) ?? ""}
        onDismiss={() => commitCallFlow(cancelCallOutcomeFlow())}
        onSaved={() => {
          commitCallFlow(cancelCallOutcomeFlow());
          void fetchLeads("pull");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7FA", // Desk background
  },
  toolRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  selectBar: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 8,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    gap: 8,
  },
  selectAllHit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 36,
  },
  selectAllLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: "#94A3B8",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: {
    backgroundColor: "#0F6B4C",
    borderColor: "#0F6B4C",
  },
  checkboxMark: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 16,
  },
  cardSelectRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
  },
  massBtn: {
    marginLeft: "auto",
    borderWidth: 1,
    borderColor: "#0F6B4C",
    backgroundColor: "#0F6B4C",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  massBtnDisabled: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
  },
  massBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  massBtnTextDisabled: {
    color: "#94A3B8",
  },
  massHint: {
    fontSize: 12,
    color: "#64748B",
    marginBottom: 8,
    lineHeight: 18,
  },
  toolChip: {
    borderWidth: 1,
    borderColor: "#D5E4DC",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#FFFFFF",
  },
  toolChipActive: {
    backgroundColor: "#E7F6EF",
    borderColor: "#0F6B4C",
  },
  toolChipText: {
    color: "#0F172A",
    fontSize: 12,
    fontWeight: "700",
  },
  selectionNote: {
    marginHorizontal: 16,
    marginBottom: 8,
    color: "#475569",
    fontSize: 12,
    lineHeight: 17,
  },
  headerBlock: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    gap: 8,
  },
  titleCountRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  addLeadBtn: {
    backgroundColor: "#0F6B4C",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  addLeadBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  viewToggle: {
    flexDirection: "row",
    backgroundColor: "#E8EEF2",
    borderRadius: 999,
    padding: 3,
  },
  viewToggleSide: {
    width: 42,
    height: 32,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  viewToggleOn: {
    backgroundColor: "#152336",
  },
  listGlyph: {
    width: 14,
    gap: 3,
  },
  listGlyphLine: {
    height: 2,
    borderRadius: 1,
  },
  boardGlyph: {
    width: 14,
    height: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 2,
  },
  boardGlyphCell: {
    width: 6,
    height: 6,
    borderRadius: 1,
  },
  titleText: {
    fontSize: 22,
    fontWeight: "800",
    color: "#152336",
    letterSpacing: -0.4,
  },
  countText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#5B6775",
  },
  presenceBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#ECFDF5",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  presenceText: {
    flex: 1,
    marginRight: 8,
    color: "#0F6B4C",
    fontWeight: "700",
    fontSize: 13,
  },
  presenceClear: { color: "#0F172A", fontWeight: "700", fontSize: 13 },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  filterIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  filterIconBtnOn: {
    backgroundColor: "#0F6B4C",
    borderColor: "#0F6B4C",
  },
  filterGlyph: {
    width: 16,
    height: 12,
    justifyContent: "space-between",
  },
  filterGlyphLine: {
    height: 1.5,
    borderRadius: 1,
  },
  filterGlyphKnob: {
    position: "absolute",
    top: -2.5,
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.5,
    backgroundColor: "#FFFFFF",
  },
  filterGlyphKnobLeft: {
    left: 1,
  },
  filterGlyphKnobRight: {
    right: 1,
  },
  searchBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    paddingHorizontal: 12,
    height: 40,
  },
  searchIcon: {
    fontSize: 14,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: "#1E2A38",
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
  },
  clearBtnText: {
    fontSize: 12,
    color: "#94A3B8",
    fontWeight: "700",
  },
  filterScrollContainer: {
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  filterRow: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  filtersBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D8DEE6",
    flexShrink: 0,
  },
  filtersBtnActive: {
    backgroundColor: "#0F6B4C",
    borderColor: "#0F6B4C",
  },
  filtersBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0F6B4C",
  },
  filtersBtnTextActive: {
    color: "#FFFFFF",
  },
  sortSummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  sortSummaryText: {
    flex: 1,
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
  },
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  modalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === "android" ? 28 : 36,
    paddingTop: 10,
  },
  modalHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#CBD5E1",
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#1E2A38",
  },
  sheetGrab: {
    paddingTop: 8,
    paddingBottom: 8,
    alignItems: "center",
  },
  sheetTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sheetClose: {
    fontSize: 16,
    fontWeight: "700",
    color: "#64748B",
  },
  sheetScroll: {
    maxHeight: 420,
  },
  sortChipOn: {
    backgroundColor: "#152336",
    borderColor: "#152336",
  },
  sortChipOnText: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  checkLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1E2A38",
  },
  filterFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 12,
  },
  clearAllText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#64748B",
    paddingHorizontal: 4,
  },
  applyBtn: {
    flex: 1,
    backgroundColor: "#0F6B4C",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  applyBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  addNote: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
    marginBottom: 12,
  },
  addInput: {
    borderWidth: 1,
    borderColor: "#D8DEE6",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: "#1E2A38",
    marginBottom: 8,
    backgroundColor: "#FFFFFF",
  },
  modalSectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 8,
    marginTop: 4,
  },
  modalOptions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  modalOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  modalOptionActive: {
    backgroundColor: "#ECFDF5",
    borderColor: "#0F6B4C",
  },
  modalOptionText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
  },
  modalOptionTextActive: {
    color: "#0F6B4C",
    fontWeight: "700",
  },
  modalDone: {
    marginTop: 4,
    backgroundColor: "#0F6B4C",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  modalDoneText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  onlinePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#16A34A",
  },
  onlineText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#15803D",
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D8DEE6",
  },
  filterChipActive: {
    backgroundColor: "#1E2A38",
    borderColor: "#1E2A38",
  },
  filterChipRedActive: {
    backgroundColor: "#E11D48",
    borderColor: "#E11D48",
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#5B6775",
  },
  filterChipTextActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  listContainer: {
    flex: 1,
  },
  listContent: {
    padding: 14,
    paddingBottom: Platform.OS === "android" ? 36 : 24,
    gap: 10,
  },
  boardList: {
    flex: 1,
  },
  boardRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "stretch",
  },
  boardColumn: {
    width: 286,
    marginRight: 12,
  },
  boardCards: {
    flex: 1,
  },
  boardCardsContent: {
    gap: 8,
    paddingBottom: 16,
  },
  boardTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#334155",
  },
  boardCardWrap: {
    width: 286,
  },
  engageRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  engageItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  engageGlyph: {
    fontSize: 13,
    fontWeight: "700",
  },
  engageValue: {
    fontSize: 12,
    fontWeight: "700",
  },
  quickRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  quickBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    borderRadius: 10,
    paddingVertical: 8,
    backgroundColor: "#F8FAFC",
  },
  quickGlyph: {
    fontSize: 13,
    color: "#1E2A38",
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1E2A38",
  },
  leadCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    width: "100%",
    borderWidth: 1,
    borderColor: "#D8DEE6",
    shadowColor: "rgba(15, 23, 42, 0.04)",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 1,
    shadowRadius: 2,
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  nameContainer: {
    flex: 1,
    marginRight: 8,
  },
  leadName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1E2A38",
    flexShrink: 1,
  },
  nameWithVerify: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginBottom: 4,
    maxWidth: "100%",
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  intentBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  intentBadgeText: {
    fontSize: 9,
    fontWeight: "800",
  },
  buyerBadge: {
    backgroundColor: "#64748B",
  },
  buyerBadgeText: {
    color: "#FFFFFF",
  },
  sellerBadge: {
    backgroundColor: "#5A9A6E",
  },
  sellerBadgeText: {
    color: "#FFFFFF",
  },
  sourceText: {
    fontSize: 11,
    color: "#64748B",
    fontWeight: "500",
  },
  loginColumn: {
    alignItems: "flex-end",
    maxWidth: 108,
    gap: 4,
  },
  agentUnderLogin: {
    fontSize: 11,
    fontWeight: "700",
    color: "#475569",
    textAlign: "right",
  },
  dateText: {
    fontSize: 11,
    color: "#94A3B8",
    fontWeight: "500",
  },
  contactRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    paddingVertical: 4,
    alignItems: "center",
  },
  contactItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    maxWidth: "100%",
    flexShrink: 1,
  },
  contactValuePress: {
    flexShrink: 1,
    minWidth: 0,
  },
  contactText: {
    fontSize: 12,
    color: "#334155",
    fontWeight: "500",
  },
  cardFooterRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#F8FAFC",
  },
  assigneeText: {
    fontSize: 11,
    color: "#64748B",
  },
  assigneeName: {
    fontWeight: "600",
    color: "#1E2A38",
  },
  unassignedText: {
    fontSize: 11,
    color: "#94A3B8",
    fontStyle: "italic",
  },
  scoreBadge: {
    backgroundColor: "#FEF2F2",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  scoreText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#EF4444",
  },
  centerState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 32,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    color: "#64748B",
    fontWeight: "500",
  },
  errorIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1E2A38",
    marginBottom: 4,
  },
  errorSubtitle: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 18,
    marginBottom: 16,
  },
  retryBtn: {
    backgroundColor: "#0F6B4C",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  emptyIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1E2A38",
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 18,
  },
  clearFilterBtn: {
    marginTop: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  clearFilterBtnText: {
    fontSize: 12,
    color: "#0F6B4C",
    fontWeight: "700",
  },
});
