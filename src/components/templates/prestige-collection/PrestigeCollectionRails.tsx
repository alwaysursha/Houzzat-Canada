"use client";

import { useEffect, useState } from "react";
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
import styles from "./prestige-collection.module.css";

type Rails = {
  featured: ListingCardData[];
  sold: ListingCardData[];
};

async function loadRails(signal: AbortSignal): Promise<Rails> {
  const response = await fetch("/api/listings/home-rails?limit=6", {
    signal,
    credentials: "same-origin",
  });
  if (!response.ok) return { featured: [], sold: [] };
  const data = (await response.json()) as {
    newListings?: ListingCardData[];
    sold?: ListingCardData[];
  };
  return {
    featured: Array.isArray(data.newListings) ? data.newListings.slice(0, 6) : [],
    sold: Array.isArray(data.sold) ? data.sold.slice(0, 6) : [],
  };
}

export function PrestigeCollectionRails() {
  const [rails, setRails] = useState<Rails | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadRails(controller.signal)
      .then(setRails)
      .catch(() => setRails({ featured: [], sold: [] }));
    return () => controller.abort();
  }, []);

  return (
    <>
      <Rail
        id="pc-featured"
        kicker="Selected homes"
        title="Featured properties"
        href="/search?transactionType=SALE"
        listings={rails?.featured ?? null}
        empty="Listings appear here when this workspace has an authorized feed."
      />
      <Rail
        id="pc-sold"
        kicker="Recent transactions"
        title="Recently sold"
        href="/search?status=SOLD&transactionType=SALE"
        listings={rails?.sold ?? null}
        empty="Sold prices appear here for authorized visitors when a listing feed is connected."
      />
    </>
  );
}

function Rail({
  id,
  kicker,
  title,
  href,
  listings,
  empty,
}: {
  id: string;
  kicker: string;
  title: string;
  href: string;
  listings: ListingCardData[] | null;
  empty: string;
}) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <div className={styles.wrap}>
        <div className={styles.sectionHead}>
          <div>
            <p className={styles.kicker}>{kicker}</p>
            <h2 id={id}>{title}</h2>
          </div>
          <Link href={href} className={styles.buttonGhost}>
            View all
          </Link>
        </div>
        {listings == null ? (
          <p className={styles.muted}>Loading published listings.</p>
        ) : listings.length === 0 ? (
          <p className={styles.muted}>{empty}</p>
        ) : (
          <div className={styles.grid}>
            {listings.map((listing) => (
              <ListingCard key={listing.mlsNumber} listing={listing} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function ListingCard({ listing }: { listing: ListingCardData }) {
  const price =
    isClosedListingStatus(listing.status) && listing.soldPrice != null
      ? listing.soldPrice
      : listing.listPrice;
  return (
    <article className={styles.card}>
      <ListingLink href={listingPath(listing)}>
        {listing.primaryImageUrl ? (
          <ListingPhoto
            src={listing.primaryImageUrl}
            alt={listing.addressLine || listing.city || "Property"}
            width={1200}
            height={900}
            className={styles.media}
          />
        ) : (
          <div className={styles.media} />
        )}
        <div className={styles.cardBody}>
          <p className={styles.kicker}>
            {listingStatusLabel(listing.status, listing.transactionType)}
          </p>
          <p className={styles.price}>{formatListPrice(price, listing.transactionType)}</p>
          <p>{formatListingAddress(listing)[0]}</p>
          <p className={styles.muted}>
            {[listing.city, formatListingBedsLabel(listing)].filter(Boolean).join(" · ")}
          </p>
        </div>
      </ListingLink>
    </article>
  );
}
