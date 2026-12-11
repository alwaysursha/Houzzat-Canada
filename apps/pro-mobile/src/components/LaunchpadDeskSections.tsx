/**
 * Production Launchpad board sections that the mobile snapshot does not include:
 * appointment requests, hot-lead spotlight, action queue, agenda, activity, dialer.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Clipboard,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { mobileApiClient } from "../api/client";
import { setPlayUpdateBusy } from "../lib/play-app-update";
import { dialerBlocksPlayUpdate } from "../lib/play-app-update-policy";
import { CallOutcomeSheet } from "./CallOutcomeSheet";
import {
  cachedLeadPhone,
  cachedListingAddress,
  ensureLeadSummary,
  ensureListingAddress,
  rememberLeadListPhones,
} from "../lib/lead-contact-cache";
import { useAuth } from "../state/AuthContext";
import { unwrapGlobalAppointmentsList } from "../lib/appointment-response";
import {
  activityMatches,
  isDialable,
  launchpadAgenda,
  launchpadBookings,
  phonesFromLeadsPayload,
  readActivityItems,
  telHref,
  type LaunchpadActivityFilter,
  type LaunchpadDeskActivity,
  type LaunchpadQueueFilter,
} from "../lib/launchpad-desk";
import { withQuery } from "../lib/query-string";
import {
  cancelCallOutcomeFlow,
  createCallOutcomeRequestId,
  DIALER_STAYED_FOREGROUND_MS,
  noteCallOutcomeAppState,
  noteDialerHandedOff,
  openCallOutcomeIfReturned,
  settleForegroundFallback,
  startCallOutcomeFlow,
  type CallOutcomeFlow,
} from "../lib/call-outcome-session";
import type { MobileGlobalAppointment } from "../types/lead";

type TaskRow = {
  id: string;
  title: string;
  dueAt: string;
  overdue: boolean;
  lead: {
    id: string;
    customer: { name: string | null; email: string } | null;
  } | null;
};

type ContactRow = {
  id: string;
  source: string;
  listingMls: string | null;
  customer: { name: string | null; email: string } | null;
};

type HotRow = {
  id: string;
  customer: { name: string | null; email: string } | null;
  meta?: string | null;
};

type CallTarget = {
  leadId: string;
  name: string;
  phone: string;
  requestId: string;
};

const QUEUE_FILTERS: Array<{ id: LaunchpadQueueFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "overdue", label: "Overdue" },
  { id: "contact", label: "Contact" },
];

const ACTIVITY_FILTERS: Array<{ id: LaunchpadActivityFilter; label: string }> = [
  { id: "all", label: "All activity" },
  { id: "listings", label: "Listing views" },
  { id: "alerts", label: "Alert opens" },
  { id: "crm", label: "CRM updates" },
];

function displayName(person: { name: string | null; email: string } | null | undefined): string {
  return person?.name?.trim() || person?.email?.trim() || "Lead";
}

function sourceLabel(source: string): string {
  return source.replaceAll("_", " ").toLowerCase();
}

function dueLabel(iso: string, overdue: boolean): string {
  const day = new Date(iso).toLocaleString("en-CA", {
    timeZone: "America/Toronto",
    month: "short",
    day: "numeric",
  });
  return overdue ? `Overdue since ${day}` : `Due ${day}`;
}

const ZERO_COUNT = "#94A3B8";
const OVERDUE_RED = "#E11D48";

function countColor(value: number, color: string, overdue = false): string {
  if (value === 0) return ZERO_COUNT;
  if (overdue) return OVERDUE_RED;
  return color;
}

function DeskAction({
  label,
  tone,
  onPress,
}: {
  label: string;
  tone: "call" | "open";
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.actionBtn, tone === "call" ? styles.actionCall : styles.actionOpen]}
      activeOpacity={0.8}
      onPress={onPress}
    >
      <Text style={[styles.actionLabel, tone === "call" && styles.actionLabelOn]}>{label}</Text>
    </TouchableOpacity>
  );
}

export type LaunchpadDeskSlots = {
  appointments: React.ReactNode;
  engagements: React.ReactNode;
  actions: React.ReactNode;
};

export function LaunchpadDeskSections({
  revision,
  dueTodayCount,
  hotLeads,
  tasks,
  contacts,
  onOpenLead,
  onOpenTasks,
  onOpenAppointment,
  onOpenChat,
  refreshControl,
  children,
}: {
  revision: number;
  dueTodayCount: number;
  hotLeads: HotRow[];
  tasks: TaskRow[];
  contacts: ContactRow[];
  onOpenLead: (leadId: string) => void;
  onOpenTasks: () => void;
  onOpenAppointment: (appointmentId: string) => void;
  onOpenChat: (leadId: string, title: string) => void;
  refreshControl?: React.ReactElement;
  children: (slots: LaunchpadDeskSlots) => React.ReactNode;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appointments, setAppointments] = useState<MobileGlobalAppointment[]>([]);
  const [activity, setActivity] = useState<LaunchpadDeskActivity[]>([]);
  const { activeWorkspace } = useAuth();
  const workspaceId = activeWorkspace?.id ?? "";
  const [phones, setPhones] = useState<Map<string, string>>(new Map());
  const [places, setPlaces] = useState<Map<string, string>>(new Map());
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [queue, setQueue] = useState<LaunchpadQueueFilter>("all");
  const [activityFilter, setActivityFilter] = useState<LaunchpadActivityFilter>("all");
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const [callFlow, setCallFlow] = useState<CallOutcomeFlow>({ status: "idle" });
  const callFlowRef = useRef<CallOutcomeFlow>({ status: "idle" });
  const dialerSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commitCallFlow = useCallback((next: CallOutcomeFlow) => {
    callFlowRef.current = next;
    setCallFlow(next);
  }, []);

  useEffect(() => {
    setPlayUpdateBusy("dialer-launchpad", dialerBlocksPlayUpdate(callFlow.status));
    return () => setPlayUpdateBusy("dialer-launchpad", false);
  }, [callFlow.status]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        if (dialerSettleTimer.current) {
          clearTimeout(dialerSettleTimer.current);
          dialerSettleTimer.current = null;
        }
      }
      commitCallFlow(noteCallOutcomeAppState(callFlowRef.current, next));
    });
    return () => {
      sub.remove();
      if (dialerSettleTimer.current) clearTimeout(dialerSettleTimer.current);
    };
  }, [commitCallFlow]);

  const hasDeskData = useRef(false);

  const load = useCallback(async () => {
    if (!hasDeskData.current) setLoading(true);
    setError(null);
    const [appointmentRes, activityRes, leadsRes] = await Promise.all([
      mobileApiClient.get<unknown>("/appointments"),
      mobileApiClient.get<unknown>(withQuery("/activity", { category: "all", take: 12 })),
      mobileApiClient.get<unknown>(withQuery("/leads", { limit: 100, page: 1 })),
    ]);
    const stale = (result: { ok: boolean; message?: string }) =>
      !result.ok && result.message === "stale-session";
    if (
      !workspaceId ||
      !mobileApiClient.workspaceStill(workspaceId) ||
      stale(appointmentRes) ||
      stale(activityRes) ||
      stale(leadsRes)
    ) {
      setLoading(false);
      return;
    }
    const problems: string[] = [];
    if (!appointmentRes.ok) {
      problems.push(appointmentRes.message || "Appointments unavailable");
    }
    if (activityRes.ok) {
      setActivity(readActivityItems(activityRes.data));
      hasDeskData.current = true;
    } else {
      problems.push(activityRes.message || "Activity unavailable");
    }
    if (leadsRes.ok && workspaceId) {
      rememberLeadListPhones(workspaceId, leadsRes.data);
      setPhones(phonesFromLeadsPayload(leadsRes.data));
    }
    const nextAppointments = appointmentRes.ok
      ? unwrapGlobalAppointmentsList(appointmentRes.data)
      : [];
    if (appointmentRes.ok) {
      setAppointments(nextAppointments);
      hasDeskData.current = true;
    }
    setError(problems.length > 0 ? problems.join(" · ") : null);
    setLoading(false);
    if (!appointmentRes.ok) return;
    const mlsNumbers = [
      ...new Set(
        nextAppointments
          .map((row) => row.listingMls?.trim())
          .filter((mls): mls is string => Boolean(mls)),
      ),
    ];
    const resolvedPlaces = new Map<string, string>();
    await Promise.all(
      mlsNumbers.map(async (mls) => {
        const known = cachedListingAddress(mls);
        const address = known !== undefined ? known : await ensureListingAddress(mls);
        if (address) resolvedPlaces.set(mls, address);
      }),
    );
    setPlaces(resolvedPlaces);
  }, [workspaceId]);

  useEffect(() => {
    void load();
  }, [load, revision]);

  const bookings = useMemo(
    () => launchpadBookings(appointments, Date.now(), places),
    [appointments, places],
  );

  useEffect(() => {
    if (!workspaceId) return;
    const ids = [
      ...tasks.flatMap((task) => (task.lead ? [task.lead.id] : [])),
      ...contacts.map((lead) => lead.id),
      ...activity.map((item) => item.leadId),
      ...hotLeads.map((lead) => lead.id),
    ];
    const missing = [...new Set(ids)].filter(
      (id) => cachedLeadPhone(workspaceId, id) === undefined,
    );
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(missing.map((id) => ensureLeadSummary(workspaceId, id))).then(() => {
      if (cancelled) return;
      setPhones((current) => {
        const next = new Map(current);
        let changed = false;
        for (const id of missing) {
          const phone = cachedLeadPhone(workspaceId, id);
          if (!phone || next.get(id) === phone) continue;
          next.set(id, phone);
          changed = true;
        }
        return changed ? next : current;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, tasks, contacts, activity, hotLeads]);
  const agenda = useMemo(() => launchpadAgenda(appointments), [appointments]);
  const visibleActivity = useMemo(
    () => activity.filter((row) => activityMatches(activityFilter, row.category)),
    [activity, activityFilter],
  );
  const queueTasks = tasks.filter((task) => queue === "all" || task.overdue);
  const awaitingCount = bookings.filter((row) => row.awaiting).length;

  const phoneFor = (leadId: string | null | undefined): string | null => {
    if (!leadId) return null;
    return phones.get(leadId) ?? null;
  };

  const copyMls = (mls: string) => {
    Clipboard.setString(mls);
    Alert.alert("Copied", `MLS ${mls} copied.`);
  };

  const confirmAppointment = (bookingId: string, leadId: string | null) => {
    if (confirmingId) return;
    setConfirmingId(bookingId);
    const endpoint = leadId
      ? `/leads/${encodeURIComponent(leadId)}/appointments/${encodeURIComponent(bookingId)}`
      : `/appointments/${encodeURIComponent(bookingId)}`;
    void mobileApiClient
      .patch<unknown>(endpoint, { status: "CONFIRMED" })
      .then((res) => {
        if (!res.ok) {
          Alert.alert("Could not confirm", res.message || "The appointment was not confirmed.");
          return;
        }
        setRespondingId(null);
        Alert.alert("Appointment confirmed", "The lead is notified by the same confirmation as Calendar.");
        void load();
      })
      .catch(() => {
        Alert.alert("Could not confirm", "The appointment was not confirmed.");
      })
      .finally(() => setConfirmingId(null));
  };

  const placeCall = (phone: string, lead: { id: string; name: string } | null) => {
    if (!isDialable(phone) || callFlowRef.current.status !== "idle") return;
    const href = telHref(phone);
    if (!lead) {
      void Linking.openURL(href).catch(() => {
        Alert.alert("Call unavailable", "Could not open the phone dialer.");
      });
      return;
    }
    const requestId = createCallOutcomeRequestId();
    setCallTarget({ leadId: lead.id, name: lead.name, phone, requestId });
    commitCallFlow(startCallOutcomeFlow(requestId));
    void (async () => {
      try {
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

  const notice = error ? (
    <TouchableOpacity onPress={() => void load()} style={styles.notice}>
      <Text style={styles.error}>{error}. Tap to retry.</Text>
    </TouchableOpacity>
  ) : null;

  return (
    <>
      {children({
        appointments: (
          <View style={styles.wrap}>
            <View style={styles.panel}>
              <View style={styles.head}>
                <Text style={styles.heading}>Appointment Requests</Text>
                <Text style={styles.countLine}>
                  <Text style={{ color: countColor(awaitingCount, "#0F6B4C"), fontWeight: "800" }}>
                    {awaitingCount}
                  </Text>
                  {" new"}
                </Text>
              </View>
              {loading && bookings.length === 0 ? (
                <ActivityIndicator color="#0F6B4C" />
              ) : bookings.length === 0 ? (
                <Text style={styles.empty}>No showing or valuation requests are waiting.</Text>
              ) : (
                bookings.map((booking) => (
                    <View key={booking.id} style={styles.requestCard}>
                      <View style={styles.tagRow}>
                        <View style={[styles.tag, booking.awaiting ? styles.tagWait : styles.tagBooked]}>
                          <Text style={[styles.tagText, booking.awaiting ? styles.tagWaitText : styles.tagBookedText]}>
                            {booking.awaiting ? "Awaiting reply" : "Booked"}
                          </Text>
                        </View>
                        <View style={[styles.tag, styles.tagKind]}>
                          <Text style={[styles.tagText, styles.tagKindText]}>{booking.kindLabel}</Text>
                        </View>
                        {booking.mls ? (
                          <TouchableOpacity
                            style={[styles.tag, styles.tagMls]}
                            delayLongPress={350}
                            onLongPress={() => copyMls(booking.mls as string)}
                          >
                            <Text style={[styles.tagText, styles.tagMlsText]}>MLS {booking.mls}</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      {booking.leadId ? (
                        <TouchableOpacity
                          activeOpacity={0.75}
                          onPress={() => onOpenLead(booking.leadId as string)}
                        >
                          <Text style={styles.leadLink} numberOfLines={1}>
                            {booking.person}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <Text style={styles.leadName} numberOfLines={1}>
                          {booking.person}
                        </Text>
                      )}
                      {booking.street ? (
                        <Text style={styles.street} numberOfLines={2}>
                          {booking.street}
                        </Text>
                      ) : null}
                      <Text style={styles.requestedLine}>
                        <Text style={styles.requestedLabel}>Date requested: </Text>
                        {booking.requestedLabel}
                      </Text>
                      <TouchableOpacity
                        style={styles.reviewBtn}
                        activeOpacity={0.85}
                        onPress={() =>
                          setRespondingId((current) =>
                            current === booking.id ? null : booking.id,
                          )
                        }
                      >
                        <Text style={styles.reviewText}>
                          {respondingId === booking.id ? "Hide" : "Respond"}
                        </Text>
                      </TouchableOpacity>
                      {respondingId === booking.id ? (
                        <View style={styles.respondRow}>
                          {phoneFor(booking.leadId) || booking.phone ? (
                            <TouchableOpacity
                              style={styles.respondBtn}
                              onPress={() => {
                                const phone = phoneFor(booking.leadId) || booking.phone;
                                if (!phone) return;
                                placeCall(phone, booking.leadId
                                  ? { id: booking.leadId, name: booking.person }
                                  : null);
                              }}
                            >
                              <Text style={styles.respondText}>Call</Text>
                            </TouchableOpacity>
                          ) : null}
                          {booking.leadId ? (
                            <TouchableOpacity
                              style={styles.respondBtn}
                              onPress={() => onOpenChat(booking.leadId as string, booking.person)}
                            >
                              <Text style={styles.respondText}>Message</Text>
                            </TouchableOpacity>
                          ) : null}
                          {booking.email ? (
                            <TouchableOpacity
                              style={styles.respondBtn}
                              onPress={() => {
                                void Linking.openURL(`mailto:${booking.email}`).catch(() => {
                                  Alert.alert("Email unavailable", "Could not open email.");
                                });
                              }}
                            >
                              <Text style={styles.respondText}>Email</Text>
                            </TouchableOpacity>
                          ) : null}
                          {booking.awaiting ? (
                            <TouchableOpacity
                              style={[styles.respondBtn, styles.respondConfirm]}
                              disabled={confirmingId === booking.id}
                              onPress={() => confirmAppointment(booking.id, booking.leadId)}
                            >
                              <Text style={styles.respondConfirmText}>
                                {confirmingId === booking.id ? "…" : "Confirm"}
                              </Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  ))
              )}
            </View>
            <View style={styles.panel}>
              <View style={styles.head}>
                <Text style={styles.heading}>Upcoming appointments</Text>
                <Text style={{ color: countColor(agenda.length, "#0F6B4C"), fontWeight: "800" }}>
                  {agenda.length}
                </Text>
              </View>
              {loading && agenda.length === 0 ? (
                <ActivityIndicator color="#0F6B4C" />
              ) : agenda.length === 0 ? (
                <Text style={styles.empty}>Nothing is booked ahead.</Text>
              ) : (
                agenda.map((event) => (
                  <TouchableOpacity
                    key={event.id}
                    style={styles.row}
                    activeOpacity={0.75}
                    onPress={() => onOpenAppointment(event.id)}
                  >
                    <View style={styles.dayBox}>
                      <Text style={styles.dayText}>{event.dayLabel}</Text>
                    </View>
                    <View style={styles.rowCopy}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {event.title}
                      </Text>
                      <Text style={styles.rowMeta} numberOfLines={1}>
                        {event.whenLabel}
                      </Text>
                    </View>
                    <Text style={styles.chevron}>›</Text>
                  </TouchableOpacity>
                ))
              )}
            </View>
            {notice}
          </View>
        ),
        engagements: (
          <View style={styles.pinnedPage}>
            <View style={styles.pinnedBar}>
              <View style={styles.head}>
                <Text style={styles.heading}>Recent activity</Text>
                <Text style={{ color: countColor(visibleActivity.length, "#0284C7"), fontWeight: "800" }}>
                  {visibleActivity.length}
                </Text>
              </View>
              <View style={styles.filterBar}>
                {ACTIVITY_FILTERS.map((item) => {
                  const selected = activityFilter === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.filterItem, selected && styles.filterItemOn]}
                      onPress={() => setActivityFilter(item.id)}
                    >
                      <Text
                        style={[styles.filterLabel, selected && styles.filterLabelOn]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <ScrollView
              style={styles.pinnedScroll}
              contentContainerStyle={styles.pinnedList}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              refreshControl={refreshControl}
            >
              {loading && activity.length === 0 ? (
                <ActivityIndicator color="#0F6B4C" />
              ) : visibleActivity.length === 0 ? (
                <Text style={styles.empty}>No recent activity in this view.</Text>
              ) : (
                visibleActivity.map((item) => {
                  const phone = phoneFor(item.leadId);
                  return (
                    <View key={item.id} style={styles.row}>
                      <TouchableOpacity
                        style={styles.rowCopy}
                        activeOpacity={0.75}
                        onPress={() => onOpenLead(item.leadId)}
                      >
                        <Text style={styles.rowPerson} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.rowTitle} numberOfLines={2}>
                          {item.action}
                        </Text>
                        <Text style={styles.rowMeta} numberOfLines={1}>
                          {item.whenLabel} · {item.kindLabel}
                        </Text>
                      </TouchableOpacity>
                      {phone ? (
                        <DeskAction
                          label="Call"
                          tone="call"
                          onPress={() => placeCall(phone, { id: item.leadId, name: item.name })}
                        />
                      ) : (
                        <DeskAction
                          label="Open"
                          tone="open"
                          onPress={() => onOpenLead(item.leadId)}
                        />
                      )}
                    </View>
                  );
                })
              )}
              {notice}
            </ScrollView>
          </View>
        ),
        actions: (
          <View style={styles.pinnedPage}>
            <View style={styles.pinnedBar}>
              <View style={styles.head}>
                <Text style={styles.heading}>Action queue</Text>
                <Text style={styles.countLine}>
                  <Text style={{ color: countColor(dueTodayCount, "#F59E0B"), fontWeight: "800" }}>
                    {dueTodayCount}
                  </Text>
                  {` due today`}
                </Text>
              </View>
              <View style={styles.filterBar}>
                {QUEUE_FILTERS.map((item) => {
                  const selected = queue === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.filterItem, selected && styles.filterItemOn]}
                      onPress={() => setQueue(item.id)}
                    >
                      <Text
                        style={[
                          styles.filterLabel,
                          selected && (item.id === "overdue" ? styles.filterOverdue : styles.filterLabelOn),
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <ScrollView
              style={styles.pinnedScroll}
              contentContainerStyle={styles.pinnedList}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              refreshControl={refreshControl}
            >
              {queue === "contact" ? (
                contacts.length === 0 ? (
                  <Text style={styles.empty}>No open general contact requests</Text>
                ) : (
                  contacts.slice(0, 8).map((lead) => {
                    const name = displayName(lead.customer);
                    const phone = phoneFor(lead.id);
                    const detail = lead.listingMls
                      ? `${sourceLabel(lead.source)} · MLS ${lead.listingMls}`
                      : sourceLabel(lead.source);
                    return (
                      <View key={lead.id} style={styles.row}>
                        <TouchableOpacity
                          style={styles.rowCopy}
                          activeOpacity={0.75}
                          onPress={() => onOpenLead(lead.id)}
                        >
                          <Text style={styles.rowPerson} numberOfLines={1}>
                            {name}
                          </Text>
                          <Text style={styles.rowMeta} numberOfLines={1}>
                            {detail}
                          </Text>
                        </TouchableOpacity>
                        {phone ? (
                          <DeskAction
                            label="Call"
                            tone="call"
                            onPress={() => placeCall(phone, { id: lead.id, name })}
                          />
                        ) : (
                          <DeskAction
                            label="Open"
                            tone="open"
                            onPress={() => onOpenLead(lead.id)}
                          />
                        )}
                      </View>
                    );
                  })
                )
              ) : queueTasks.length === 0 ? (
                <Text style={styles.empty}>
                  {queue === "overdue" ? "No overdue tasks." : "No open tasks."}
                </Text>
              ) : (
                queueTasks.map((task) => {
                  const name = displayName(task.lead?.customer);
                  const phone = phoneFor(task.lead?.id);
                  const openTask = () =>
                    task.lead ? onOpenLead(task.lead.id) : onOpenTasks();
                  return (
                    <View key={task.id} style={styles.row}>
                      <TouchableOpacity
                        style={styles.rowCopy}
                        activeOpacity={0.75}
                        onPress={openTask}
                      >
                        <Text style={styles.rowTitle} numberOfLines={2}>
                          {task.title}
                        </Text>
                        <Text style={styles.rowPerson} numberOfLines={1}>
                          {name}
                        </Text>
                        <Text style={[styles.rowMeta, task.overdue && styles.overdueText]}>
                          {dueLabel(task.dueAt, task.overdue)}
                        </Text>
                      </TouchableOpacity>
                      {phone ? (
                        <DeskAction
                          label="Call"
                          tone="call"
                          onPress={() =>
                            placeCall(phone, task.lead ? { id: task.lead.id, name } : null)
                          }
                        />
                      ) : (
                        <DeskAction label="Open" tone="open" onPress={openTask} />
                      )}
                    </View>
                  );
                })
              )}
              {notice}
            </ScrollView>
          </View>
        ),
      })}
      {callTarget && callFlow.status === "open" ? (
        <CallOutcomeSheet
          visible
          leadId={callTarget.leadId}
          customerName={callTarget.name}
          phoneLabel={callTarget.phone}
          requestId={callTarget.requestId}
          onDismiss={() => {
            commitCallFlow(cancelCallOutcomeFlow());
            setCallTarget(null);
          }}
          onSaved={() => {
            commitCallFlow(cancelCallOutcomeFlow());
            setCallTarget(null);
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  panel: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  pinnedPage: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  pinnedBar: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: "#E2E8F0",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  pinnedScroll: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: "#E2E8F0",
  },
  pinnedList: { paddingHorizontal: 16, paddingBottom: 16 },
  requestCard: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
  },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 11, fontWeight: "800" },
  tagWait: { backgroundColor: "#FEF3C7" },
  tagWaitText: { color: "#B45309" },
  tagBooked: { backgroundColor: "#ECFDF5" },
  tagBookedText: { color: "#0F6B4C" },
  tagKind: { backgroundColor: "#E0F2FE" },
  tagKindText: { color: "#0369A1" },
  tagMls: { backgroundColor: "#F1F5F9" },
  tagMlsText: { color: "#334155" },
  leadLink: { fontSize: 16, fontWeight: "700", color: "#0F6B4C", textDecorationLine: "underline" },
  leadName: { fontSize: 16, fontWeight: "700", color: "#152336" },
  street: { fontSize: 14, lineHeight: 20, color: "#334155" },
  requestedLine: { fontSize: 15, fontWeight: "800", color: "#152336" },
  requestedLabel: { fontSize: 15, fontWeight: "600", color: "#64748B" },
  reviewBtn: {
    height: 40,
    borderRadius: 10,
    backgroundColor: "#0F6B4C",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  reviewText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", letterSpacing: 0.4 },
  respondRow: { flexDirection: "row", gap: 8 },
  respondBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  respondText: { color: "#152336", fontSize: 12, fontWeight: "800" },
  respondConfirm: { backgroundColor: "#0F6B4C", borderColor: "#0F6B4C" },
  respondConfirmText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 28,
    marginBottom: 4,
    gap: 12,
  },
  heading: { flex: 1, fontSize: 16, fontWeight: "700", color: "#152336" },
  countLine: { fontSize: 13, fontWeight: "600", color: "#64748B" },
  empty: { color: "#64748B", fontSize: 14, lineHeight: 20, paddingVertical: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  rowCopy: { flex: 1, gap: 2, minWidth: 0 },
  rowTitle: { color: "#152336", fontSize: 15, fontWeight: "700", lineHeight: 20 },
  rowPerson: { color: "#152336", fontSize: 14, fontWeight: "600" },
  rowMeta: { color: "#64748B", fontSize: 13, lineHeight: 18 },
  overdueText: { color: "#E11D48", fontWeight: "700" },
  status: {
    alignSelf: "flex-start",
    overflow: "hidden",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
  },
  statusWait: { color: "#B45309", backgroundColor: "#FEF3C7" },
  statusBooked: { color: "#0F6B4C", backgroundColor: "#ECFDF5" },
  actionBtn: {
    width: 76,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  actionCall: { backgroundColor: "#0F6B4C" },
  actionOpen: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1" },
  actionLabel: { color: "#152336", fontSize: 13, fontWeight: "700" },
  actionLabelOn: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  detail: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 12,
    gap: 8,
    marginBottom: 8,
  },
  link: { color: "#0F6B4C", fontSize: 14, fontWeight: "700" },
  dayBox: {
    width: 58,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  dayText: { color: "#0F6B4C", fontSize: 12, fontWeight: "800", textAlign: "center" },
  chevron: { color: "#94A3B8", fontSize: 22, fontWeight: "400" },
  filterBar: {
    flexDirection: "row",
    backgroundColor: "#F1F5F9",
    borderRadius: 12,
    padding: 3,
    gap: 3,
    marginBottom: 4,
  },
  filterItem: {
    flex: 1,
    minHeight: 34,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  filterItemOn: { backgroundColor: "#FFFFFF" },
  filterLabel: { color: "#64748B", fontSize: 11, fontWeight: "700", textAlign: "center" },
  filterLabelOn: { color: "#0F6B4C" },
  filterOverdue: { color: "#E11D48" },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#152336",
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: 0.4,
    marginTop: 8,
  },
  keys: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
    marginTop: 12,
  },
  key: {
    width: "31%",
    height: 48,
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  keyText: { fontSize: 18, fontWeight: "700", color: "#152336" },
  dialActions: { flexDirection: "row", gap: 8, marginTop: 12 },
  dialCall: {
    flex: 1.2,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#0F6B4C",
    alignItems: "center",
    justifyContent: "center",
  },
  dialSide: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryOff: { opacity: 0.45 },
  notice: { marginTop: 4, marginBottom: 8 },
  error: { color: "#B45309", fontSize: 13, fontWeight: "600" },
});
