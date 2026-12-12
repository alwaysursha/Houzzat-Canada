"use client";

import { useState, type FormEvent } from "react";
import { LEAD_CONTACT_ATTESTATION } from "@/lib/agent/advanced-lead-request";
import { formatPhoneAsYouType } from "@/lib/phone/format";

type ConsentBasis = "" | "express" | "implied";

const fieldClass =
  "w-full rounded-md border border-[#d8dee6] px-3 py-2 text-sm";

export function AdvancedLeadForm({
  pending,
  onClose,
  onCreate,
}: {
  pending: boolean;
  onClose: () => void;
  onCreate: (body: Record<string, unknown>) => Promise<string | null>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [attested, setAttested] = useState(false);
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(false);
  const [buyer, setBuyer] = useState(true);
  const [seller, setSeller] = useState(false);
  const [city, setCity] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [beds, setBeds] = useState("");
  const [baths, setBaths] = useState("");
  const [buyerAlerts, setBuyerAlerts] = useState(false);
  const [address, setAddress] = useState("");
  const [weeklyReports, setWeeklyReports] = useState(false);
  const [basis, setBasis] = useState<ConsentBasis>("");
  const [method, setMethod] = useState<"verbal" | "written" | "electronic">("written");
  const [obtainedAt, setObtainedAt] = useState("");
  const [obtainedBy, setObtainedBy] = useState("");
  const [disclosures, setDisclosures] = useState(false);
  const [relationship, setRelationship] = useState("existing_business");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [buyerScope, setBuyerScope] = useState(false);
  const [sellerScope, setSellerScope] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!buyer && !seller) {
      setError("Select a buyer profile, a seller profile, or both.");
      return;
    }
    const emailValue = email.trim();
    const phoneValue = phone.trim();
    if (!name.trim()) {
      setError("Enter a first name.");
      return;
    }
    if (emailValue && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)) {
      setError("Enter a valid email address.");
      return;
    }
    if (phoneValue && phoneValue.replace(/\D/g, "").length < 10) {
      setError("Enter a valid phone number.");
      return;
    }
    if (!emailValue && !phoneValue) {
      setError("Enter a valid email address or phone number.");
      return;
    }
    if (!emailValue && (sendWelcomeEmail || buyerAlerts || weeklyReports)) {
      setError("Add an email address before sending email.");
      return;
    }
    const scope = [
      buyerScope ? "buyer_digest" : null,
      sellerScope ? "seller_report" : null,
    ].filter((item): item is string => Boolean(item));
    const consent =
      basis === ""
        ? undefined
        : {
            basis,
            obtainedAt: obtainedAt || undefined,
            scope,
            authorizedChannels: scope.length ? ["email"] : [],
            evidenceRef: evidenceRef.trim() || undefined,
            ...(basis === "express"
              ? {
                  method,
                  expressObtainedBy: obtainedBy.trim() || undefined,
                  disclosuresConfirmed: disclosures,
                }
              : {
                  impliedRelationship: relationship,
                  effectiveFrom: effectiveFrom || undefined,
                  expiresAt: expiresAt || undefined,
                }),
          };
    const price = (value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return undefined;
      const parsed = Number(trimmed);
      return Number.isFinite(parsed) ? Math.round(parsed) : undefined;
    };
    const body: Record<string, unknown> = {
      name: name.trim(),
      email: emailValue || undefined,
      phone: phoneValue || undefined,
      attestation: { confirmed: true, statement: LEAD_CONTACT_ATTESTATION },
      sendWelcomeEmail,
      profiles: { buyer, seller },
      buyerSearch: buyer
        ? {
            cities: city.trim() ? [city.trim()] : undefined,
            minPrice: price(minPrice),
            maxPrice: price(maxPrice),
            minBeds: price(beds),
            minBaths: price(baths),
            alerts: buyerAlerts,
          }
        : undefined,
      sellerProperty:
        seller && address.trim()
          ? { address: address.trim(), weeklyReports }
          : undefined,
      consent,
    };
    const message = await onCreate(body);
    if (message) setError(message);
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center sm:p-4">
      <button
        type="button"
        className="absolute inset-0 bg-[#1e2a38]/40"
        aria-label="Close"
        onClick={onClose}
      />
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="relative z-10 max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl border border-[#d8dee6] bg-white p-5 shadow-xl"
      >
        <h3 className="text-[16px] font-bold text-[#1e2a38]">Add New Lead</h3>
        <label className="block text-xs font-semibold text-[#334155]">
          Full name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            autoComplete="name"
            className={`${fieldClass} mt-1`}
          />
        </label>
        <p className="text-xs text-[#64748b]">
          Enter an email, a phone number, or both. Last name is optional.
        </p>
        <label className="block text-xs font-semibold text-[#334155]">
          Email — optional when a phone number is entered
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            className={`${fieldClass} mt-1`}
          />
        </label>
        <label className="block text-xs font-semibold text-[#334155]">
          Phone — optional when an email address is entered
          <input
            value={phone}
            onChange={(event) => setPhone(formatPhoneAsYouType(event.target.value))}
            autoComplete="tel"
            inputMode="tel"
            placeholder="(123) 456 - 7890"
            className={`${fieldClass} mt-1`}
          />
        </label>
        <label className="flex min-h-11 items-start gap-2 text-sm text-[#1e2a38]">
          <input
            type="checkbox"
            className="mt-1"
            checked={attested}
            onChange={(event) => setAttested(event.target.checked)}
            required
          />
          <span>{LEAD_CONTACT_ATTESTATION}</span>
        </label>
        <label className="flex min-h-11 items-start gap-2 text-sm text-[#334155]">
          <input
            type="checkbox"
            className="mt-1"
            checked={sendWelcomeEmail}
            onChange={(event) => setSendWelcomeEmail(event.target.checked)}
          />
          <span>Send Welcome Email to this lead</span>
        </label>
        <details className="rounded-md border border-[#d8dee6] p-3">
          <summary className="cursor-pointer text-sm font-semibold text-[#1e2a38]">
            Advanced Settings
          </summary>
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap gap-4">
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={buyer}
                  onChange={(event) => setBuyer(event.target.checked)}
                />
                Buyer
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={seller}
                  onChange={(event) => setSeller(event.target.checked)}
                />
                Seller
              </label>
            </div>
            {buyer ? (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-[#334155]">
                  Buyer search
                </legend>
                <input
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  placeholder="City"
                  className={fieldClass}
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={minPrice}
                    onChange={(event) => setMinPrice(event.target.value)}
                    placeholder="Min price"
                    inputMode="numeric"
                    className={fieldClass}
                  />
                  <input
                    value={maxPrice}
                    onChange={(event) => setMaxPrice(event.target.value)}
                    placeholder="Max price"
                    inputMode="numeric"
                    className={fieldClass}
                  />
                  <input
                    value={beds}
                    onChange={(event) => setBeds(event.target.value)}
                    placeholder="Min beds"
                    inputMode="numeric"
                    className={fieldClass}
                  />
                  <input
                    value={baths}
                    onChange={(event) => setBaths(event.target.value)}
                    placeholder="Min baths"
                    inputMode="numeric"
                    className={fieldClass}
                  />
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={buyerAlerts}
                    onChange={(event) => setBuyerAlerts(event.target.checked)}
                  />
                  Email property alerts
                </label>
              </fieldset>
            ) : null}
            {seller ? (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-[#334155]">
                  Seller property
                </legend>
                <input
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder="Property address"
                  className={fieldClass}
                />
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={weeklyReports}
                    onChange={(event) => setWeeklyReports(event.target.checked)}
                  />
                  Weekly neighbourhood report
                </label>
              </fieldset>
            ) : null}
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-[#334155]">
                Customer consent for those emails
              </legend>
              <select
                value={basis}
                onChange={(event) => setBasis(event.target.value as ConsentBasis)}
                className={fieldClass}
                aria-label="Consent basis"
              >
                <option value="">Not documented</option>
                <option value="express">Express consent</option>
                <option value="implied">Implied consent</option>
              </select>
              {basis === "express" ? (
                <>
                  <select
                    value={method}
                    onChange={(event) =>
                      setMethod(event.target.value as typeof method)
                    }
                    className={fieldClass}
                    aria-label="How express consent was obtained"
                  >
                    <option value="verbal">Verbal</option>
                    <option value="written">Written</option>
                    <option value="electronic">Electronic</option>
                  </select>
                  <input
                    value={obtainedBy}
                    onChange={(event) => setObtainedBy(event.target.value)}
                    placeholder="Obtained by"
                    className={fieldClass}
                  />
                  <input
                    type="date"
                    value={obtainedAt}
                    onChange={(event) => setObtainedAt(event.target.value)}
                    aria-label="Consent obtained on"
                    className={fieldClass}
                  />
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={disclosures}
                      onChange={(event) => setDisclosures(event.target.checked)}
                    />
                    Required disclosures were confirmed
                  </label>
                </>
              ) : null}
              {basis === "implied" ? (
                <>
                  <select
                    value={relationship}
                    onChange={(event) => setRelationship(event.target.value)}
                    className={fieldClass}
                    aria-label="Implied consent relationship"
                  >
                    <option value="existing_business">Existing business relationship</option>
                    <option value="existing_non_business">Existing non-business relationship</option>
                    <option value="inquiry">Inquiry</option>
                    <option value="business_card">Business card</option>
                  </select>
                  <input
                    type="date"
                    value={effectiveFrom}
                    onChange={(event) => setEffectiveFrom(event.target.value)}
                    aria-label="Implied consent effective from"
                    className={fieldClass}
                  />
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(event) => setExpiresAt(event.target.value)}
                    aria-label="Implied consent expires"
                    className={fieldClass}
                  />
                </>
              ) : null}
              {basis ? (
                <>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={buyerScope}
                      onChange={(event) => setBuyerScope(event.target.checked)}
                    />
                    Covers buyer property alerts
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={sellerScope}
                      onChange={(event) => setSellerScope(event.target.checked)}
                    />
                    Covers seller neighbourhood reports
                  </label>
                  <input
                    value={evidenceRef}
                    onChange={(event) => setEvidenceRef(event.target.value)}
                    placeholder="Evidence reference (optional)"
                    className={fieldClass}
                  />
                </>
              ) : null}
            </fieldset>
          </div>
        </details>
        {error ? <p className="text-xs text-[#e11d48]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 items-center rounded-md px-3 py-2 text-xs font-semibold text-[#64748b]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending || !attested}
            className="inline-flex min-h-11 items-center rounded-md bg-[#5b9aaa] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            Create lead
          </button>
        </div>
      </form>
    </div>
  );
}
