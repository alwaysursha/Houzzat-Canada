"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ListingStatus,
  ListingTransactionType,
} from "@prisma/client";
import { useSession } from "next-auth/react";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useClientToolsVerification } from "@/components/auth/ClientToolsVerificationProvider";
import { useOptionalCustomerChatController } from "@/components/customer-chat/CustomerChatProvider";
import { QuickPropertyInquiry } from "@/components/listings/QuickPropertyInquiry";
import {
  CUSTOMER_CHAT_SEND_ROUTE,
  CUSTOMER_CHAT_TEXT_MAX_LENGTH,
  customerChatSendBody,
  parseCustomerChatSendFailure,
  shouldSkipCustomerChatSubmit,
} from "@/lib/customer-chat/query";
import {
  normalizeCustomerChatDraft,
  normalizeCustomerChatListingContext,
} from "@/lib/customer-chat/floating-chat";
import {
  adoptGuestQuickInquiryDraft,
  clearQuickInquiryDraft,
  quickInquiryDraftKey,
  quickInquiryGuestSessionId,
  quickInquiryMessageBody,
  readQuickInquiryDraft,
  writeQuickInquiryDraft,
  type QuickInquiryDraftStorage,
} from "@/lib/customer-chat/quick-inquiry-draft";
import { inquiryKindFromListing } from "@/lib/listings/quick-inquiry-kind";

function browserDraftStorage(): QuickInquiryDraftStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function currentListingCallback(canonicalPath: string): string {
  if (typeof window === "undefined") return canonicalPath;
  const path = `${window.location.pathname}${window.location.search}`;
  return path.startsWith("/") && !path.startsWith("//") ? path : canonicalPath;
}

async function readJson(res: Response): Promise<unknown> {
  try {
    const text = await res.text();
    if (!text) return null;
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function ListingQaPanel({
  mlsNumber,
  addressLine,
  city,
  canonicalPath,
  status,
  transactionType,
  detailsLocked,
}: {
  mlsNumber: string;
  addressLine: string;
  city: string;
  canonicalPath: string;
  status: ListingStatus | string;
  transactionType: ListingTransactionType | string;
  detailsLocked: boolean;
  title?: string;
  hint?: string;
  /** @deprecated WhatsApp expert number is unused; kept for call-site compatibility. */
  expertWhatsApp?: string | null;
}) {
  const { status: authStatus, data } = useSession();
  const { openAuth } = useAuthModal();
  const { openClientToolsVerification } = useClientToolsVerification();
  const chat = useOptionalCustomerChatController();
  const userId = data?.user?.id ?? null;
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const sendInFlightRef = useRef(false);
  const kind = inquiryKindFromListing({
    status,
    transactionType,
    detailsLocked,
  });

  useEffect(() => {
    const storage = browserDraftStorage();
    if (!storage) return;
    const host = window.location.hostname;
    if (authStatus === "authenticated" && userId) {
      setDraft(
        adoptGuestQuickInquiryDraft({
          storage,
          host,
          mlsNumber,
          userId,
        }),
      );
      return;
    }
    if (authStatus === "unauthenticated") {
      const key = quickInquiryDraftKey({
        host,
        mlsNumber,
        sessionId: quickInquiryGuestSessionId(storage),
      });
      setDraft(readQuickInquiryDraft(storage, key));
    }
  }, [authStatus, mlsNumber, userId]);

  function persistDraft(value: string) {
    const next = normalizeCustomerChatDraft(value);
    setDraft(next);
    setError("");
    setSuccess("");
    const storage = browserDraftStorage();
    if (!storage) return;
    const host = window.location.hostname;
    const sessionId =
      authStatus === "authenticated" && userId
        ? userId
        : quickInquiryGuestSessionId(storage);
    writeQuickInquiryDraft(
      storage,
      quickInquiryDraftKey({ host, mlsNumber, sessionId }),
      next,
    );
  }

  async function onRequestSend() {
    const listingContext = normalizeCustomerChatListingContext({
      mlsNumber,
      addressLine,
      city,
    });
    if (!listingContext) return;
    const question = normalizeCustomerChatDraft(draft).trim();
    if (!question) return;

    if (authStatus === "loading") return;

    if (authStatus !== "authenticated") {
      persistDraft(draft);
      openAuth({
        mode: "sign-in",
        callbackUrl: currentListingCallback(canonicalPath),
      });
      return;
    }

    if (
      shouldSkipCustomerChatSubmit({
        body: question,
        inFlight: sendInFlightRef.current,
        canSend: true,
      })
    ) {
      return;
    }

    sendInFlightRef.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const body = quickInquiryMessageBody(question, {
        path: canonicalPath,
        addressLine,
        city,
        mlsNumber,
      });
      const res = await fetch(CUSTOMER_CHAT_SEND_ROUTE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(customerChatSendBody(body)),
      });
      const json = await readJson(res);
      if (!res.ok) {
        const failure = parseCustomerChatSendFailure(
          res.status,
          json,
          res.headers.get("Retry-After"),
        );
        const serverError =
          json &&
          typeof json === "object" &&
          "error" in json &&
          typeof (json as { error?: unknown }).error === "string"
            ? (json as { error: string }).error
            : failure.message;
        setError(serverError);
        if (failure.kind === "verification") {
          openClientToolsVerification({
            callbackUrl: currentListingCallback(canonicalPath),
          });
        }
        if (failure.kind === "auth") {
          persistDraft(draft);
          openAuth({
            mode: "sign-in",
            callbackUrl: currentListingCallback(canonicalPath),
          });
        }
        return;
      }
      const storage = browserDraftStorage();
      if (storage && userId) {
        clearQuickInquiryDraft(
          storage,
          quickInquiryDraftKey({
            host: window.location.hostname,
            mlsNumber,
            sessionId: userId,
          }),
        );
      }
      setDraft("");
      setSuccess("Message sent.");
      chat?.setListingContext(listingContext);
    } catch {
      setError("Couldn’t send your message. Please try again.");
    } finally {
      sendInFlightRef.current = false;
      setBusy(false);
    }
  }

  return (
    <QuickPropertyInquiry
      kind={kind}
      draft={draft}
      onDraftChange={persistDraft}
      onRequestSend={() => {
        void onRequestSend();
      }}
      busy={busy}
      error={error || undefined}
      success={success || undefined}
      maxLength={CUSTOMER_CHAT_TEXT_MAX_LENGTH}
    />
  );
}
