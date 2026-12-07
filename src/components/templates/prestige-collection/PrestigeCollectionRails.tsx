"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ListingPhoto } from "@/components/listings/ListingPhoto";
import { ListingLink } from "@/components/listings/ListingLink";
import {
  formatListingAddress,
  formatListingBedsLabel,
  formatListPrice,
  isClosedListingStatus,
  listingStatusLabel,
} from "@/lib/listings/constants";
import { listingPath } from "@/lib/listings/listing-path";
import type { ListingCard as ListingCardData } from "@/lib/listings/types";
import { Reveal, SplitWords } from "./PrestigeMotion";
import styles from "./prestige-collection.module.css";

type Rails = { featured: ListingCardData[]; sold: ListingCardData[] };

export function PrestigeCollectionRails({ children }: { children?: ReactNode }) {
  const [rails, setRails] = useState<Rails | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/listings/home-rails?limit=6", { signal: controller.signal, credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) return { featured: [], sold: [] };
        const data = (await response.json()) as { newListings?: ListingCardData[]; sold?: ListingCardData[] };
        return {
          featured: Array.isArray(data.newListings) ? data.newListings.slice(0, 6) : [],
          sold: Array.isArray(data.sold) ? data.sold.slice(0, 3) : [],
        };
      })
      .then(setRails)
      .catch(() => setRails({ featured: [], sold: [] }));
    return () => controller.abort();
  }, []);

  return (
    <>
      <Rail
        index="02"
        eyebrow="The current collection"
        title="Homes worth"
        accent="a closer look."
        href="/search?transactionType=SALE"
        aside="View all residences"
        listings={rails?.featured ?? null}
        empty="Listings appear here when this workspace has an authorized feed."
      />
      {children}
      <Rail
        index="05"
        eyebrow="Recent results"
        title="Once listed,"
        accent="now sold."
        href="/search?status=SOLD&transactionType=SALE"
        aside="View recent sales"
        listings={rails?.sold ?? null}
        empty="Sold prices appear here when an authorized feed provides them."
      />
    </>
  );
}

function Rail({
  index,
  eyebrow,
  title,
  accent,
  href,
  aside,
  listings,
  empty,
}: {
  index: string;
  eyebrow: string;
  title: string;
  accent: string;
  href: string;
  aside: string;
  listings: ListingCardData[] | null;
  empty: string;
}) {
  return (
    <section className={styles.section}>
      <div className={styles.wrap}>
        <div className={styles.sectionHead}>
          <div>
            <p className={styles.indexRow}><span className={styles.kicker}>{index}</span><span className={styles.rule} /><span className={styles.label}>{eyebrow}</span></p>
            <h2 className={styles.title}>
              <SplitWords text={title} /> <em className={styles.serif}><SplitWords text={accent} delay={0.12} /></em>
            </h2>
          </div>
          <Link className={styles.linkLine} href={href}>{aside}</Link>
        </div>
        {listings === null ? <p className={styles.muted}>Loading published listings.</p> : null}
        {listings && listings.length === 0 ? <p className={styles.muted}>{empty}</p> : null}
        {listings && listings.length > 0 ? (
          <div className={`${styles.grid} ${styles.cards}`}>
            {listings.map((listing, index) => {
              const closed = isClosedListingStatus(listing.status);
              const address = formatListingAddress(listing).join(", ");
              return (
                <Reveal key={listing.mlsNumber} delay={index * 0.05}>
                <ListingLink href={listingPath(listing)} className={styles.listing} data-cursor="view">
                  {listing.primaryImageUrl ? (
                    <ListingPhoto src={listing.primaryImageUrl} alt="" width={1200} height={900} />
                  ) : (
                    <div className={styles.listingMedia} />
                  )}
                  <span className={styles.listingBody}>
                    <span className={styles.price}>
                      {closed && listing.soldPrice != null
                        ? formatListPrice(listing.soldPrice, listing.transactionType)
                        : formatListPrice(listing.listPrice, listing.transactionType)}
                    </span>
                    <span className={styles.address}>{address}</span>
                    <span className={styles.specs}>
                      <span>{listingStatusLabel(listing.status)}</span>
                      <span>{formatListingBedsLabel(listing)}</span>
                    </span>
                  </span>
                </ListingLink>
                </Reveal>
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}
