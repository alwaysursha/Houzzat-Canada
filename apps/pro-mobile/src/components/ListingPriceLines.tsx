import React from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  presentTransactionPrice,
  type TransactionPriceInput,
} from "../lib/transaction-price";

export function ListingPriceLines({
  listing,
  detail = false,
}: {
  listing: TransactionPriceInput;
  detail?: boolean;
}) {
  const price = presentTransactionPrice(listing);
  if (!price.primaryAmount && !price.unavailable) return null;

  if (!detail) {
    return (
      <View>
        {price.primaryAmount ? (
          <Text style={styles.compactPrimary}>{price.primaryAmount}</Text>
        ) : (
          <Text style={styles.compactPrimary}>{price.unavailable}</Text>
        )}
        {price.secondaryAmount ? (
          <Text style={styles.compactSecondary}>
            {price.secondaryLabel} {price.secondaryAmount}
          </Text>
        ) : price.unavailable && price.primaryAmount ? (
          <Text style={styles.compactSecondary}>{price.unavailable}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.detail}>
      {price.primaryAmount ? (
        <Text style={styles.detailPrimary}>
          {price.primaryLabel ? `${price.primaryLabel}  ` : ""}
          {price.primaryAmount}
        </Text>
      ) : null}
      {price.unavailable ? (
        <Text style={styles.unavailable}>{price.unavailable}</Text>
      ) : null}
      {price.secondaryAmount ? (
        <Text style={styles.detailSecondary}>
          {price.secondaryLabel} {price.secondaryAmount}
        </Text>
      ) : null}
      {price.comparison ? (
        <Text style={styles.comparison}>{price.comparison}</Text>
      ) : null}
      {price.percentOfAsking ? (
        <Text style={styles.comparison}>{price.percentOfAsking}</Text>
      ) : null}
      {price.closedOn ? <Text style={styles.comparison}>{price.closedOn}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  compactPrimary: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0F766E",
  },
  compactSecondary: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
  },
  detail: {
    flex: 1,
    gap: 2,
  },
  detailPrimary: {
    fontSize: 26,
    fontWeight: "800",
    color: "#0F766E",
  },
  detailSecondary: {
    fontSize: 14,
    fontWeight: "700",
    color: "#334155",
  },
  unavailable: {
    fontSize: 13,
    fontWeight: "700",
    color: "#B45309",
  },
  comparison: {
    fontSize: 13,
    fontWeight: "600",
    color: "#475569",
  },
});
