import React from "react";
import { StyleSheet, Text, View } from "react-native";

export type LeadAcquisitionInfo = {
  originalSource: string;
  channel: string;
  campaign: string | null;
  firstVisit: string | null;
  registeredAt: string | null;
  registrationPage: string | null;
  registrationProperty: string | null;
  latestSource: string | null;
  recorded: boolean;
};

function when(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function pageLabel(path: string | null): string | null {
  if (!path) return null;
  if (path.length <= 42) return path;
  return `${path.slice(0, 40)}…`;
}

export function LeadAcquisitionSection({
  acquisition,
}: {
  acquisition: LeadAcquisitionInfo | null | undefined;
}) {
  const source = acquisition?.recorded ? acquisition.originalSource : "Unknown";
  const channel = acquisition?.recorded ? acquisition.channel : "Unknown";
  const rows: Array<[string, string]> = [
    ["Original Source", source || "Unknown"],
    ["Channel", channel || "Unknown"],
  ];
  if (acquisition?.campaign) rows.push(["Campaign", acquisition.campaign]);
  rows.push(["First Visit", when(acquisition?.firstVisit ?? null) ?? "Not Recorded"]);
  const registered = when(acquisition?.registeredAt ?? null);
  if (registered) rows.push(["Registration", registered]);
  const page = pageLabel(acquisition?.registrationPage ?? null);
  if (page) rows.push(["Registration Page", page]);
  if (acquisition?.registrationProperty) {
    rows.push(["Registration Property", acquisition.registrationProperty]);
  }
  if (acquisition?.latestSource && acquisition.latestSource !== source) {
    rows.push(["Latest Source", acquisition.latestSource]);
  } else if (acquisition?.latestSource) {
    rows.push(["Latest Source", acquisition.latestSource]);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Lead Acquisition</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
    gap: 7,
  },
  title: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1E293B",
    marginBottom: 2,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  label: {
    fontSize: 12,
    color: "#64748B",
    flexShrink: 0,
  },
  value: {
    fontSize: 12,
    fontWeight: "600",
    color: "#1E293B",
    flex: 1,
    textAlign: "right",
  },
});
