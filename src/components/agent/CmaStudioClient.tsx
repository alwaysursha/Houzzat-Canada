"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CmaRadiusMap } from "@/components/agent/CmaRadiusMap";
import { CmaReportAppearance } from "@/components/agent/CmaReportAppearance";
import { formatCad, parseCadAmount } from "@/lib/cma/money";
import { recordedArea, recordedCount } from "@/lib/cma/recorded-fact";
import { buildAgentComparable } from "@/lib/cma/studio-manual-comp";
import { STUDIO_PROPERTY_TYPES } from "@/lib/cma/studio-subject";
import { deliveryReadiness } from "@/lib/cma/studio-share";

const LEAD_ATTESTATION =
  "I confirm I have documented the applicable permission or lawful basis to contact this lead.";
import {
  recommendationRangeRelationship,
  summarizeSoldEvidence,
  soldEvidencePrice,
  type EvidenceSummary,
} from "@/lib/cma/valuation";
import type { CmaSelectedComp } from "@/lib/cma/schema";

const STAGES = [
  { label: "Property", step: 0 },
  { label: "Comparables", step: 2 },
  { label: "Valuation", step: 4 },
  { label: "Report & Deliver", step: 5 },
] as const;

function stageIndex(step: number) {
  if (step <= 1) return 0;
  if (step <= 3) return 1;
  if (step === 4) return 2;
  return 3;
}

type Origin = "MLS" | "HISTORICAL" | "MANUAL";
type Hit = {
  mlsNumber: string;
  addressLine: string;
  city: string;
  status: string;
  listPrice: number;
  soldPrice: number | null;
  lat: number;
  lng: number;
  beds: number;
  baths: number;
  sqft: number | null;
  yearBuilt: number | null;
  parkingSpaces: number | null;
  propertyType: string;
};
type DiscoveryHistory = {
  mlsNumber: string;
  status: string;
  listPrice: number | null;
  soldPrice: number | null;
  listedAt: string | null;
  soldAt: string | null;
  cycle: "current" | "earlier";
};
type DiscoveryCandidate = {
  mlsNumber: string;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  status: string;
  propertyType: string;
};
type DiscoveryView = {
  origin: Origin;
  mlsNumber: string | null;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  province: string | null;
  postalCode: string | null;
  community: string | null;
  propertyType: (typeof STUDIO_PROPERTY_TYPES)[number] | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  yearBuilt: number | null;
  parkingSpaces: number | null;
  garageType: string | null;
  lotSizeArea: string | null;
  lat: number | null;
  lng: number | null;
  location: { quality: "mls" | "street" | "unresolved"; note: string };
  photos: string[];
  history: DiscoveryHistory[];
  fields: Array<{ label: string; value: string | null; source: "current" | "historical" | "unknown"; detail: string | null }>;
  missingEssential: string[];
};
type PlaceHit = {
  label: string;
  city?: string;
  lat?: number;
  lng?: number;
  houseNumber?: string | null;
  subtitle?: string;
};
type ClientHit = { id: string; name: string | null; email: string | null; phone: string | null };
type SavedDraft = { id: string; address: string | null; city: string; updatedAt: string; revoked: boolean };
const DRAFT_STORAGE_KEY = "houzzat.cma.studioDraft";

function currentStudioSession(input: {
  step: number;
  searchMode: "radius" | "polygon";
  radiusKm: string;
  soldDays: string;
  expand: boolean;
  ring: Array<{ lat: number; lng: number }>;
}) {
  const radius = Number(input.radiusKm);
  const days = Number(input.soldDays);
  return {
    step: Math.min(6, Math.max(0, input.step)),
    searchMode: input.searchMode,
    radiusKm: Number.isFinite(radius) ? Math.min(12, Math.max(0.5, radius)) : 1.5,
    soldAgeDays: Number.isFinite(days) ? Math.min(365, Math.max(30, Math.round(days))) : 90,
    expand: input.expand,
    ring: input.ring.slice(0, 40),
  };
}

function money(value: number | null | undefined): string {
  return formatCad(value);
}

function priceLabel(value: string): string {
  if (!value.trim()) return "Not set";
  const parsed = parseCadAmount(value);
  if (!parsed.ok || parsed.amount == null) return "Enter a valid price";
  return formatCad(parsed.amount);
}

function optionalNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}

export function CmaStudioClient({
  initialMode = null,
  initialAddress = null,
}: {
  initialMode?: "manual" | "auto" | null;
  initialAddress?: string | null;
}) {
  const [step, setStep] = useState(0);
  const [creationMode, setCreationMode] = useState<"manual" | "auto" | null>(initialMode);
  const [origin, setOrigin] = useState<Origin>("MLS");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [places, setPlaces] = useState<PlaceHit[]>([]);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [unitNumber, setUnitNumber] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [community, setCommunity] = useState("");
  const [province, setProvince] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [correctOpen, setCorrectOpen] = useState(false);
  const [discovery, setDiscovery] = useState<DiscoveryView | null>(null);
  const [discoveryCandidates, setDiscoveryCandidates] = useState<DiscoveryCandidate[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [clientStatus, setClientStatus] = useState<"idle" | "loading" | "results" | "empty">("idle");
  const [selected, setSelected] = useState<Hit | null>(null);
  const [addressLine, setAddressLine] = useState("");
  const [city, setCity] = useState("");
  const [propertyType, setPropertyType] = useState<"" | (typeof STUDIO_PROPERTY_TYPES)[number]>("");
  const [beds, setBeds] = useState("");
  const [baths, setBaths] = useState("");
  const [sqft, setSqft] = useState("");
  const [lotSize, setLotSize] = useState("");
  const [garage, setGarage] = useState("");
  const [parking, setParking] = useState("");
  const [yearBuilt, setYearBuilt] = useState("");
  const [features, setFeatures] = useState("");
  const [conditionNote, setConditionNote] = useState("");
  const [agentNotes, setAgentNotes] = useState("");
  const [soldLimit, setSoldLimit] = useState("10");
  const [competitionOn, setCompetitionOn] = useState(true);
  const [manualAddress, setManualAddress] = useState("");
  const [manualCity, setManualCity] = useState("");
  const [manualRole, setManualRole] = useState<"SOLD" | "ACTIVE" | "CONDITIONAL">("SOLD");
  const [manualSold, setManualSold] = useState("");
  const [manualList, setManualList] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [compTab, setCompTab] = useState<"SOLD" | "ACTIVE" | "CONDITIONAL">("SOLD");
  const [previewFull, setPreviewFull] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [workspaceColor, setWorkspaceColor] = useState("#1c1917");
  const [neutralFallback, setNeutralFallback] = useState(false);
  const [reportColor, setReportColor] = useState("#1c1917");
  const [agentDefaultColor, setAgentDefaultColor] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [minBeds, setMinBeds] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [shareRevoked, setShareRevoked] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [comps, setComps] = useState<CmaSelectedComp[]>([]);
  const [pool, setPool] = useState<CmaSelectedComp[]>([]);
  const [expansion, setExpansion] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState("1.5");
  const [soldDays, setSoldDays] = useState("90");
  const [expand, setExpand] = useState(true);
  const [searchMode, setSearchMode] = useState<"radius" | "polygon">("radius");
  const [ring, setRing] = useState<Array<{ lat: number; lng: number }>>([]);
  const [photos, setPhotos] = useState<Array<{ id: string; cover: boolean }>>([]);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [clientQuery, setClientQuery] = useState("");
  const [clients, setClients] = useState<ClientHit[]>([]);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState("");
  const [invitationExpiresAt, setInvitationExpiresAt] = useState<string | null>(null);
  const [newLeadName, setNewLeadName] = useState("");
  const [newLeadEmail, setNewLeadEmail] = useState("");
  const [newLeadPhone, setNewLeadPhone] = useState("");
  const [newLeadAddress, setNewLeadAddress] = useState("");
  const [newLeadAttested, setNewLeadAttested] = useState(false);
  const [events, setEvents] = useState<Array<{ action: string; summary: string; createdAt: string }>>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);
  const updatedAtRef = useRef<string | null>(null);
  const holdPersist = useRef(false);
  const saveInFlight = useRef(false);
  const searchInFlight = useRef(false);
  const persistTimer = useRef<number | null>(null);
  const persistPromise = useRef(Promise.resolve());
  const discoveryTimer = useRef<number | null>(null);
  const discoverySeq = useRef(0);
  updatedAtRef.current = updatedAt;

  const evidence: EvidenceSummary = useMemo(() => summarizeSoldEvidence(comps), [comps]);
  const priceRelationship = useMemo(() => {
    const parsed = parseCadAmount(price);
    return recommendationRangeRelationship(
      parsed.ok ? parsed.amount : null,
      evidence.indicatedLow,
      evidence.indicatedHigh,
    );
  }, [price, evidence.indicatedLow, evidence.indicatedHigh]);
  const visible = pool.filter((comp) => {
    if (typeFilter !== "ALL" && comp.property.propertyType !== typeFilter) return false;
    if (minBeds.trim() !== "") {
      const min = Number(minBeds);
      if (Number.isFinite(min) && comp.property.beds != null && comp.property.beds < min) return false;
    }
    return true;
  });
  const sold = visible.filter((comp) => comp.role === "SOLD");
  const activeCompetition = visible.filter((comp) => comp.role === "ACTIVE");
  const conditionalCompetition = visible.filter((comp) => comp.role === "CONDITIONAL");
  const delivery = deliveryReadiness({ token, leadId, revoked: shareRevoked });

  function toggleComp(mlsNumber: string) {
    setComps((current) => {
      if (current.some((comp) => comp.mlsNumber === mlsNumber)) {
        return current.filter((comp) => comp.mlsNumber !== mlsNumber);
      }
      const found = pool.find((comp) => comp.mlsNumber === mlsNumber);
      return found ? [...current, found] : current;
    });
  }

  async function searchProperties() {
    setPending(true);
    setMessage(null);
    const [res, placeRes] = await Promise.all([
      fetch(`/api/agent/cma/studio?q=${encodeURIComponent(query)}`),
      fetch(`/api/places/autocomplete?q=${encodeURIComponent(query)}`),
    ]);
    setPending(false);
    if (!res.ok) {
      setMessage(res.status === 401 ? "Sign in to search listings." : "Property search is unavailable.");
      return;
    }
    const data = (await res.json()) as { items?: Hit[] };
    const placeData = placeRes.ok
      ? ((await placeRes.json()) as { suggestions?: PlaceHit[] })
      : { suggestions: [] };
    const items = data.items ?? [];
    const suggestions = placeData.suggestions ?? [];
    setHits(items);
    setPlaces(suggestions);
    if (items.length === 0) {
      setMessage(
        suggestions.length > 0
          ? "No MLS record matched that address. Choose an address-directory result to resolve the location, or continue with an unlisted property."
          : "No MLS record matched, and the address directory did not return a location. An unlisted property can still be entered, but comparable search needs a resolved location.",
      );
    }
  }

  async function suggestAddress(value: string, options?: { autoResolve?: boolean }) {
    const q = value.trim();
    if (discoveryTimer.current != null) window.clearTimeout(discoveryTimer.current);
    if (q.length < 3) {
      setHits([]);
      setPlaces([]);
      return;
    }
    const [res, placeRes] = await Promise.all([
      fetch(`/api/agent/cma/studio?q=${encodeURIComponent(q)}`),
      fetch(`/api/places/autocomplete?q=${encodeURIComponent(q)}`),
    ]);
    const items = res.ok ? (((await res.json()) as { items?: Hit[] }).items ?? []) : [];
    const suggestions = placeRes.ok
      ? (((await placeRes.json()) as { suggestions?: PlaceHit[] }).suggestions ?? [])
      : [];
    if (res.ok) setHits(items);
    if (placeRes.ok) setPlaces(suggestions);
    if (options?.autoResolve && items.length === 0) {
      discoveryTimer.current = window.setTimeout(() => {
        void loadDiscovery({ q });
      }, 450);
    }
  }

  async function searchClients() {
    setClientStatus("loading");
    const res = await fetch(`/api/agent/cma/studio?client=${encodeURIComponent(clientQuery)}`);
    if (!res.ok) {
      setClients([]);
      setClientStatus("empty");
      setMessage(res.status === 401 ? "Sign in to search leads." : "Lead search is unavailable.");
      return;
    }
    const data = (await res.json()) as { clients?: ClientHit[] };
    const rows = data.clients ?? [];
    setClients(rows);
    setClientStatus(rows.length > 0 ? "results" : "empty");
  }

  function choose(hit: Hit) {
    setSelected(hit);
    setAddressLine(hit.addressLine);
    setCity(hit.city);
    setLat(String(hit.lat));
    setLng(String(hit.lng));
    setBeds(String(hit.beds));
    setBaths(String(hit.baths));
    setSqft(hit.sqft == null ? "" : String(hit.sqft));
    setYearBuilt(hit.yearBuilt == null ? "" : String(hit.yearBuilt));
    setParking(hit.parkingSpaces == null ? "" : String(hit.parkingSpaces));
    setOrigin(hit.status === "ACTIVE" ? "MLS" : "HISTORICAL");
    setPlaces([]);
    setLocationNote(`Matched MLS ${hit.mlsNumber}. Specifications and location come from that record. Coordinates are not entered by hand.`);
    if (STUDIO_PROPERTY_TYPES.includes(hit.propertyType as (typeof STUDIO_PROPERTY_TYPES)[number])) {
      setPropertyType(hit.propertyType as (typeof STUDIO_PROPERTY_TYPES)[number]);
    }
    void loadDiscovery({ mls: hit.mlsNumber });
  }

  function choosePlace(place: PlaceHit) {
    setSelected(null);
    setOrigin("MANUAL");
    setAddressLine(place.label);
    if (place.city) setCity(place.city);
    if (place.lat != null && place.lng != null) {
      setLat(String(place.lat));
      setLng(String(place.lng));
    }
    setPlaces([]);
    setLocationNote(
      place.houseNumber
        ? "No MLS record was selected. Location comes from the OpenStreetMap address directory, not a surveyed rooftop. © OpenStreetMap contributors."
        : "No MLS record was selected. The directory matched the street, not a confirmed house pin, so the search uses that street location. © OpenStreetMap contributors.",
    );
    void loadDiscovery({ q: place.label });
  }

  function applyDiscovery(subject: DiscoveryView) {
    setDiscovery(subject);
    setDiscoveryCandidates([]);
    setAddressLine(subject.addressLine);
    setCity(subject.city);
    setUnitNumber(subject.unitNumber ?? "");
    setPostalCode(subject.postalCode ?? "");
    setCommunity(subject.community ?? "");
    setProvince(subject.province ?? "");
    setPropertyType(subject.propertyType ?? "");
    setBeds(subject.beds == null ? "" : String(subject.beds));
    setBaths(subject.baths == null ? "" : String(subject.baths));
    setSqft(subject.sqft == null ? "" : String(subject.sqft));
    setYearBuilt(subject.yearBuilt == null ? "" : String(subject.yearBuilt));
    setParking(subject.parkingSpaces == null ? "" : String(subject.parkingSpaces));
    setGarage(subject.garageType ?? "");
    setLotSize(subject.lotSizeArea ?? "");
    setLat(subject.lat == null ? "" : String(subject.lat));
    setLng(subject.lng == null ? "" : String(subject.lng));
    setOrigin(subject.origin);
    setLocationNote(subject.location.note);
    setSelected(
      subject.mlsNumber
        ? {
            mlsNumber: subject.mlsNumber,
            addressLine: subject.addressLine,
            city: subject.city,
            status: subject.history[0]?.status ?? "SOLD",
            listPrice: subject.history[0]?.listPrice ?? 0,
            soldPrice: subject.history[0]?.soldPrice ?? null,
            lat: subject.lat ?? 0,
            lng: subject.lng ?? 0,
            beds: subject.beds ?? 0,
            baths: subject.baths ?? 0,
            sqft: subject.sqft,
            yearBuilt: subject.yearBuilt,
            parkingSpaces: subject.parkingSpaces,
            propertyType: subject.propertyType ?? "",
          }
        : null,
    );
    if (subject.missingEssential.includes("propertyType")) setCorrectOpen(true);
  }

  async function loadDiscovery(input: { q?: string; mls?: string }) {
    const params = new URLSearchParams();
    if (input.mls) params.set("mls", input.mls);
    else if (input.q) params.set("q", input.q);
    else return;
    const seq = ++discoverySeq.current;
    setPending(true);
    const res = await fetch(`/api/agent/cma/studio/discover?${params}`);
    if (seq !== discoverySeq.current) return;
    setPending(false);
    if (!res.ok) {
      setMessage(res.status === 401 ? "Sign in to look up this address." : "Address lookup is unavailable.");
      return;
    }
    const data = (await res.json()) as {
      subject?: DiscoveryView | null;
      candidates?: DiscoveryCandidate[];
      ambiguous?: boolean;
    };
    if (data.ambiguous) {
      setDiscovery(null);
      setDiscoveryCandidates(data.candidates ?? []);
      setMessage("More than one property is at this address. Choose the unit.");
      return;
    }
    if (!data.subject) {
      setDiscovery(null);
      setDiscoveryCandidates([]);
      setLocationNote("This address is not in MLS inventory, and its location could not be resolved. Comparable search needs a resolved location.");
      return;
    }
    if (!data.subject.city) {
      setMessage("The address directory did not include a city. Add the city before generating.");
      setCorrectOpen(true);
    }
    applyDiscovery(data.subject);
  }

  function subjectFields(originOverride?: Origin) {
    const chosen = originOverride ?? origin;
    return {
      origin: chosen,
      mlsNumber: chosen === "MANUAL" ? null : selected?.mlsNumber ?? null,
      addressLine,
      unitNumber: unitNumber.trim() || null,
      city,
      province: province.trim() || null,
      postalCode: postalCode.trim() || null,
      community: community.trim() || null,
      propertyType,
      beds: optionalNumber(beds),
      baths: optionalNumber(baths),
      sqft: optionalNumber(sqft),
      lat: Number(lat),
      lng: Number(lng),
      yearBuilt: optionalNumber(yearBuilt),
      parkingSpaces: optionalNumber(parking),
      lotSizeArea: lotSize.trim() || null,
      garageType: garage.trim() || null,
      features: features.trim() || null,
      conditionNote: conditionNote.trim() || null,
      agentNotes: agentNotes.trim() || null,
    };
  }

  async function saveDraft(
    nextStep = 2,
    quiet = false,
    originOverride?: Origin,
  ): Promise<{ id: string; updatedAt: string } | null> {
    if (!propertyType) {
      setMessage("Choose the property category. An unknown category is not filled in automatically.");
      return null;
    }
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (
      lat.trim() === "" ||
      lng.trim() === "" ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      setMessage(
        "This address is not matched to an MLS record, and its location is unresolved. Choose an MLS listing or an address-directory result before searching. Do not type latitude or longitude.",
      );
      return null;
    }
    setPending(true);
    setMessage(null);
    const res = await fetch("/api/agent/cma/studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId,
        recipientName: recipientName.trim() || null,
        subject: subjectFields(originOverride),
      }),
    });
    const data = (await res.json()) as { error?: string; id?: string; token?: string; updatedAt?: string };
    setPending(false);
    if (!res.ok || !data.id || !data.token || !data.updatedAt) {
      setMessage(data.error ?? "The draft could not be saved.");
      return null;
    }
    setDraftId(data.id);
    setToken(data.token);
    updatedAtRef.current = data.updatedAt;
    setUpdatedAt(data.updatedAt);
    setStep(nextStep);
    rememberDraft(data.id);
    if (!quiet) setMessage("Draft saved.");
    return { id: data.id, updatedAt: data.updatedAt };
  }

  async function generateCma() {
    const originOverride: Origin = selected
      ? selected.status === "ACTIVE"
        ? "MLS"
        : "HISTORICAL"
      : "MANUAL";
    if (!selected) setOrigin("MANUAL");
    searchInFlight.current = true;
    try {
      const saved = await saveDraft(2, true, originOverride);
      if (!saved) return;
      await findComps(saved);
      setStep(2);
      setMessage("Draft prepared. Review the comparables and confirm the recommended price before sharing.");
    } finally {
      searchInFlight.current = false;
    }
  }

  function addAgentComparable() {
    const soldPrice = parseCadAmount(manualSold);
    const listPrice = parseCadAmount(manualList);
    if (!soldPrice.ok) {
      setMessage(soldPrice.message);
      return;
    }
    if (!listPrice.ok) {
      setMessage(listPrice.message);
      return;
    }
    const built = buildAgentComparable({
      id: `agent-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      role: manualRole,
      addressLine: manualAddress,
      city: manualCity,
      propertyType: "UNKNOWN",
      beds: null,
      baths: null,
      sqft: null,
      lat: null,
      lng: null,
      listPrice: listPrice.amount,
      soldPrice: soldPrice.amount,
      soldAt: null,
      note: manualNote,
    });
    if (!built.ok) {
      setMessage(built.message);
      return;
    }
    setComps((current) => [...current, built.comp]);
    setPool((current) => [...current, built.comp]);
    setManualAddress("");
    setManualSold("");
    setManualList("");
    setManualNote("");
    setMessage("Agent-provided comparable added. It is not an MLS record and is not written into MLS inventory.");
  }

  function rememberDraft(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("draft", id);
    window.history.replaceState(null, "", url);
    window.sessionStorage.setItem(DRAFT_STORAGE_KEY, id);
  }

  function forgetDraftPointer() {
    const url = new URL(window.location.href);
    url.searchParams.delete("draft");
    window.history.replaceState(null, "", url);
    window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  }

  async function loadDraftList() {
    const res = await fetch("/api/agent/cma/studio?drafts=1");
    if (!res.ok) return;
    const data = (await res.json()) as { drafts?: SavedDraft[] };
    setDrafts(data.drafts ?? []);
  }

  async function restoreDraft(id: string) {
    holdPersist.current = true;
    const res = await fetch(`/api/agent/cma/studio/${id}`);
    if (res.status === 404 || res.status === 401) {
      holdPersist.current = false;
      forgetDraftPointer();
      setMessage(res.status === 401 ? "Sign in to open this draft." : "That draft is no longer available.");
      await loadDraftList();
      return;
    }
    if (!res.ok) {
      holdPersist.current = false;
      setMessage("The draft could not be opened.");
      return;
    }
    const data = (await res.json()) as {
      id: string;
      token: string;
      updatedAt: string;
      revoked?: boolean;
      leadId: string | null;
      recipientName?: string | null;
      invitationExpiresAt?: string | null;
      recommendedListPrice: number | null;
      recommendationNote: string | null;
      subject: {
        origin?: "MLS" | "HISTORICAL" | "MANUAL";
        mlsNumber: string | null;
        addressLine: string;
        city: string;
        propertyType: string;
        beds: number | null;
        baths: number | null;
        sqft: number | null;
        lat: number;
        lng: number;
        lotSizeArea?: string | null;
        garageType?: string | null;
        parkingSpaces?: number | null;
        yearBuilt?: number | null;
        features?: string | null;
        conditionNote?: string | null;
        agentNotes?: string | null;
        photos?: Array<{ id: string; cover: boolean }>;
        studioSession?: {
          step: number;
          searchMode: "radius" | "polygon";
          radiusKm: number;
          soldAgeDays: number;
          expand: boolean;
          ring: Array<{ lat: number; lng: number }>;
        };
      } | null;
      selectedComps: { items: CmaSelectedComp[] } | null;
      analysis?: { expansionNote?: string } | null;
      appearance?: {
        workspaceColor: string;
        neutralFallback: boolean;
        reportColor: string;
        agentDefault: string | null;
      };
    };
    if (!data.subject) {
      holdPersist.current = false;
      setMessage("That draft is no longer available.");
      return;
    }
    const session = data.subject.studioSession;
    setCreationMode("manual");
    setDraftId(data.id);
    setToken(data.token);
    setShareRevoked(data.revoked === true);
    setUpdatedAt(data.updatedAt);
    setLeadId(data.leadId);
    setRecipientName(data.recipientName ?? "");
    setInvitationExpiresAt(data.invitationExpiresAt ?? null);
    setOrigin(data.subject.origin ?? "MANUAL");
    setAddressLine(data.subject.addressLine);
    setCity(data.subject.city);
    setPropertyType(
      STUDIO_PROPERTY_TYPES.includes(data.subject.propertyType as (typeof STUDIO_PROPERTY_TYPES)[number])
        ? (data.subject.propertyType as (typeof STUDIO_PROPERTY_TYPES)[number])
        : "",
    );
    setBeds(data.subject.beds == null ? "" : String(data.subject.beds));
    setBaths(data.subject.baths == null ? "" : String(data.subject.baths));
    setSqft(data.subject.sqft == null ? "" : String(data.subject.sqft));
    setLotSize(data.subject.lotSizeArea ?? "");
    setGarage(data.subject.garageType ?? "");
    setParking(data.subject.parkingSpaces == null ? "" : String(data.subject.parkingSpaces));
    setYearBuilt(data.subject.yearBuilt == null ? "" : String(data.subject.yearBuilt));
    setFeatures(data.subject.features ?? "");
    setConditionNote(data.subject.conditionNote ?? "");
    setAgentNotes(data.subject.agentNotes ?? "");
    setLat(String(data.subject.lat));
    setLng(String(data.subject.lng));
    setPhotos((data.subject.photos ?? []).map((photo) => ({ id: photo.id, cover: photo.cover })));
    const restoredComps = data.selectedComps?.items ?? [];
    setComps(restoredComps);
    setPool(restoredComps);
    setPrice(data.recommendedListPrice == null ? "" : String(data.recommendedListPrice));
    setNote(data.recommendationNote ?? "");
    setExpansion(data.analysis?.expansionNote ?? null);
    if (data.appearance) {
      setWorkspaceColor(data.appearance.workspaceColor);
      setNeutralFallback(data.appearance.neutralFallback);
      setReportColor(data.appearance.reportColor);
      setAgentDefaultColor(data.appearance.agentDefault);
    }
    if (session) {
      setStep(session.step);
      setSearchMode(session.searchMode);
      setRadiusKm(String(session.radiusKm));
      setSoldDays(String(session.soldAgeDays));
      setExpand(session.expand);
      setRing(session.ring);
    } else {
      setStep(restoredComps.length > 0 ? 3 : 1);
    }
    rememberDraft(data.id);
    setMessage("Draft restored.");
  }

  function startNewCma() {
    holdPersist.current = true;
    forgetDraftPointer();
    setDraftId(null);
    setToken(null);
    setShareRevoked(false);
    setUpdatedAt(null);
    setCreationMode(null);
    setStep(0);
    setOrigin("MLS");
    setSelected(null);
    setQuery("");
    setHits([]);
    setAddressLine("");
    setCity("");
    setPropertyType("");
    setBeds("");
    setBaths("");
    setSqft("");
    setLotSize("");
    setGarage("");
    setParking("");
    setYearBuilt("");
    setFeatures("");
    setConditionNote("");
    setAgentNotes("");
    setLat("");
    setLng("");
    setPhotos([]);
    setComps([]);
    setPool([]);
    setRing([]);
    setPrice("");
    setNote("");
    setExpansion(null);
    setLeadId(null);
    setMessage("Started a new CMA. The previous draft is unchanged.");
    void loadDraftList();
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("draft");
    const fromSession = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    const address = params.get("address")?.trim() || initialAddress;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional mount load
    if (fromUrl) void restoreDraft(fromUrl);
    else if (address) {
      void loadDraftList();
      setAddressLine(address);
      void suggestAddress(address, { autoResolve: true });
    } else if (fromSession) void restoreDraft(fromSession);
    else void loadDraftList();
    // Restore once when the studio page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (holdPersist.current) {
      holdPersist.current = false;
      return;
    }
    if (searchInFlight.current || saveInFlight.current || !draftId || !updatedAtRef.current) return;
    const session = currentStudioSession({ step, searchMode, radiusKm, soldDays, expand, ring });
    const reportId = draftId;
    persistTimer.current = window.setTimeout(() => {
      if (searchInFlight.current || saveInFlight.current) return;
      const expected = updatedAtRef.current;
      if (!expected) return;
      persistPromise.current = fetch(`/api/agent/cma/studio/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedUpdatedAt: expected, studioSession: session }),
      }).then(async (res) => {
        const data = (await res.json().catch(() => null)) as { updatedAt?: string; error?: string } | null;
        if (res.ok && data?.updatedAt) {
          updatedAtRef.current = data.updatedAt;
          if (!saveInFlight.current) setUpdatedAt(data.updatedAt);
          return;
        }
        if (
          res.status === 409 &&
          updatedAtRef.current === expected &&
          !saveInFlight.current &&
          !searchInFlight.current
        ) {
          setMessage("Report revision changed. Reload this draft before continuing.");
        }
      });
    }, 400);
    return () => {
      if (persistTimer.current != null) window.clearTimeout(persistTimer.current);
    };
  }, [draftId, step, searchMode, radiusKm, soldDays, expand, ring]);

  async function findComps(override?: { id: string; updatedAt: string }) {
    const ownsSearch = !searchInFlight.current;
    searchInFlight.current = true;
    if (persistTimer.current != null) window.clearTimeout(persistTimer.current);
    try {
      await persistPromise.current;
      const id = override?.id ?? draftId;
      const expected = override?.updatedAt ?? updatedAtRef.current;
      if (!id || !expected) return;
      setPending(true);
      setMessage(null);
      const res = await fetch(`/api/agent/cma/studio/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedUpdatedAt: expected,
          radiusKm: Number(radiusKm),
          soldAgeDays: Number(soldDays),
          expand,
          soldLimit: optionalNumber(soldLimit) ?? 10,
          competitionLimit: competitionOn ? 6 : 0,
          boundary:
            searchMode === "polygon"
              ? { mode: "polygon", ring }
              : { mode: "radius" },
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        updatedAt?: string;
        expansionNote?: string;
        selectedComps?: CmaSelectedComp[];
        alternates?: CmaSelectedComp[];
      };
      setPending(false);
      if (res.status === 409) {
        setMessage("Report revision changed. Reload this draft before searching again.");
        return;
      }
      if (!res.ok || !data.updatedAt) {
        setMessage(data.error ?? "Comparable search is unavailable.");
        return;
      }
      updatedAtRef.current = data.updatedAt;
      setUpdatedAt(data.updatedAt);
      const selected = data.selectedComps ?? [];
      const kept = comps.filter(
        (comp) => comp.source === "AGENT" && !selected.some((item) => item.mlsNumber === comp.mlsNumber),
      );
      const next = [...selected, ...kept];
      setPool([...next, ...(data.alternates ?? [])]);
      setComps(next);
      setExpansion(data.expansionNote ?? null);
    } finally {
      if (ownsSearch) searchInFlight.current = false;
    }
  }

  async function saveEdits(): Promise<boolean> {
    if (persistTimer.current != null) window.clearTimeout(persistTimer.current);
    await persistPromise.current;
    const expected = updatedAtRef.current;
    if (!draftId || !expected) return false;
    saveInFlight.current = true;
    setPending(true);
    const parsedPrice = parseCadAmount(price);
    if (!parsedPrice.ok) {
      setPending(false);
      saveInFlight.current = false;
      setMessage(parsedPrice.message);
      return false;
    }
    const res = await fetch(`/api/agent/cma/studio/${draftId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedUpdatedAt: expected,
        selectedComps: comps,
        recommendedListPrice: parsedPrice.amount,
        recommendationNote: note.trim() || null,
        leadId,
        recipientName: recipientName.trim() || null,
        studioSession: currentStudioSession({ step, searchMode, radiusKm, soldDays, expand, ring }),
      }),
    });
    const data = (await res.json()) as { error?: string; updatedAt?: string };
    setPending(false);
    saveInFlight.current = false;
    if (res.status === 409) {
      setMessage("Report revision changed. Another device saved a newer draft.");
      return false;
    }
    if (!res.ok || !data.updatedAt) {
      setMessage(data.error ?? "The draft could not be saved.");
      return false;
    }
    updatedAtRef.current = data.updatedAt;
    setUpdatedAt(data.updatedAt);
    setMessage("Draft saved.");
    return true;
  }

  async function saveAppearance(input: {
    color: string;
    saveAsDefault: boolean;
    resetToWorkspace: boolean;
  }) {
    const expected = updatedAtRef.current;
    if (!draftId || !expected) return;
    setPending(true);
    const res = await fetch(`/api/agent/cma/studio/${draftId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedUpdatedAt: expected,
        appearance: input,
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      updatedAt?: string;
      reportColor?: string | null;
      agentDefault?: string;
    };
    setPending(false);
    if (!res.ok || !data.updatedAt) {
      setMessage(data.error ?? "The report colour could not be saved.");
      return;
    }
    updatedAtRef.current = data.updatedAt;
    setUpdatedAt(data.updatedAt);
    if (data.reportColor) setReportColor(data.reportColor);
    if (input.saveAsDefault && data.agentDefault) setAgentDefaultColor(data.agentDefault);
    if (input.resetToWorkspace && data.reportColor) setReportColor(data.reportColor);
    setPreviewRevision((value) => value + 1);
  }

  async function loadEvents() {
    if (!draftId) return;
    const res = await fetch(`/api/agent/cma/studio/${draftId}/engagement`);
    if (!res.ok) return;
    const data = (await res.json()) as { events?: Array<{ action: string; summary: string; createdAt: string }> };
    setEvents(data.events ?? []);
  }

  async function createProspect() {
    if (!newLeadAttested) {
      setMessage("Confirm permission to contact this lead before creating it.");
      return;
    }
    setPending(true);
    const res = await fetch("/api/agent/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newLeadName.trim(),
        email: newLeadEmail.trim() || undefined,
        phone: newLeadPhone.trim() || undefined,
        sendWelcomeEmail: false,
        profiles: { buyer: true, seller: Boolean(newLeadAddress.trim()) },
        ...(newLeadAddress.trim()
          ? { sellerProperty: { address: newLeadAddress.trim() } }
          : {}),
        attestation: { confirmed: true, statement: LEAD_ATTESTATION },
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
      message?: string;
      leadId?: string;
      matches?: Array<{ leadId?: string }>;
    } | null;
    setPending(false);
    if (res.status === 409) {
      const existing = data?.matches?.find((match) => match.leadId)?.leadId;
      if (existing) {
        setLeadId(existing);
        setMessage("That contact already exists in this workspace. The existing lead was selected.");
        return;
      }
      setMessage(data?.message ?? data?.error ?? "A matching lead already exists.");
      return;
    }
    if (!res.ok || !data?.leadId) {
      setMessage(data?.error ?? data?.message ?? "The lead was not created.");
      return;
    }
    setLeadId(data.leadId);
    setNewLeadAttested(false);
    setMessage("Prospective lead created. No welcome email was sent.");
  }

  async function sendInvitation(
    channel: "email" | "sms" | "whatsapp" | "chat" | "link",
    renew = false,
  ) {
    if (!draftId) return;
    if (!renew && !delivery.canShare) {
      setMessage(delivery.shareBlock);
      return;
    }
    const saved = await saveEdits();
    if (!saved) return;
    setPending(true);
    const res = await fetch(`/api/agent/cma/studio/${draftId}/invitation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(renew ? { channel: "link", renew: true } : { channel }),
    });
    const data = (await res.json()) as {
      error?: string;
      message?: string;
      url?: string;
      whatsAppHref?: string | null;
      expiresAt?: string;
    };
    setPending(false);
    if (!res.ok) {
      setMessage(data.error ?? "The invitation was not sent.");
      return;
    }
    if (data.expiresAt) setInvitationExpiresAt(data.expiresAt);
    setShareRevoked(false);
    if (channel === "whatsapp" && data.whatsAppHref) {
      window.open(data.whatsAppHref, "_blank", "noopener,noreferrer");
    }
    if (channel === "link" && data.url && !renew) {
      await navigator.clipboard.writeText(data.url).catch(() => undefined);
    }
    setMessage(data.message ?? "Invitation ready.");
    await loadEvents();
  }

  async function setShareState(action: "revoke" | "restore") {
    const expected = updatedAtRef.current;
    if (!draftId || !expected) return;
    setPending(true);
    const res = await fetch(`/api/agent/cma/studio/${draftId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedUpdatedAt: expected,
        ...(action === "revoke" ? { revoke: true } : { restoreShare: true }),
      }),
    });
    const data = (await res.json()) as { error?: string; updatedAt?: string; revoked?: boolean };
    setPending(false);
    if (res.status === 409) {
      setMessage("Report revision changed. Another device saved a newer draft.");
      return;
    }
    if (!res.ok || !data.updatedAt) {
      setMessage(data.error ?? "The share link could not be updated.");
      return;
    }
    updatedAtRef.current = data.updatedAt;
    setUpdatedAt(data.updatedAt);
    setShareRevoked(data.revoked === true);
    setMessage(data.revoked ? "Invitation revoked. This draft is unchanged." : "Invitation restored.");
    void loadDraftList();
  }

  const showWorkflow = creationMode === "manual" || (creationMode === "auto" && step >= 2);
  const removed = pool.filter((comp) => !comps.some((item) => item.mlsNumber === comp.mlsNumber));

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm" onClick={startNewCma}>New CMA</button>
        {drafts.length > 0 ? (
          <label className="min-w-0 text-sm sm:max-w-xs">
            <span className="sr-only">Saved drafts</span>
            <select
              className="w-full max-w-full rounded-lg border border-line px-3 py-2"
              value={draftId ?? ""}
              onChange={(event) => {
                if (event.target.value) void restoreDraft(event.target.value);
              }}
            >
              <option value="">Reopen a saved CMA</option>
              {drafts.map((draft) => (
                <option key={draft.id} value={draft.id}>
                  {(draft.address || "Untitled")} · {draft.city}{draft.revoked ? " · revoked" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {creationMode == null ? (
        <section className="grid gap-3 rounded-2xl bg-white p-5 shadow-sm md:grid-cols-2">
          <h2 className="md:col-span-2 text-xl text-[#1c1917]">Start a CMA</h2>
          <button type="button" className="rounded-xl border border-[#1c1917]/10 p-4 text-left" onClick={() => { setCreationMode("manual"); setStep(0); }}>
            <span className="block font-medium">Manual CMA</span>
            <span className="mt-1 block text-sm text-[#1c1917]/60">Walk through subject, comparables, adjustments, pricing, and delivery.</span>
          </button>
          <button type="button" className="rounded-xl border border-[#0f766e] bg-[#f0fdfa] p-4 text-left" onClick={() => { setCreationMode("auto"); setStep(0); }}>
            <span className="block font-medium">Auto Generate CMA</span>
            <span className="mt-1 block text-sm text-[#1c1917]/60">Select an address. The draft is prepared from the listing record when one exists.</span>
          </button>
        </section>
      ) : null}

      {creationMode != null ? (
      <ol className="grid grid-cols-4 gap-1.5">
        {STAGES.map((stage, index) => (
          <li key={stage.label} className="min-w-0">
            <button
              type="button"
              className={`w-full rounded-lg px-1.5 py-2 text-left text-xs leading-tight sm:px-3 sm:text-sm ${index === stageIndex(step) ? "bg-ink text-white" : "border border-line bg-surface text-ink/70"}`}
              onClick={() => setStep(stage.step)}
            >
              <span className={`block text-[10px] uppercase tracking-wide ${index === stageIndex(step) ? "text-white/70" : "text-canopy"}`}>{index + 1}</span>
              <span className="block leading-tight sm:hidden">{stage.label === "Comparables" ? "Comps" : stage.label === "Report & Deliver" ? "Report" : stage.label}</span>
              <span className="hidden leading-tight sm:block">{stage.label === "Report & Deliver" ? "Report" : stage.label}</span>
            </button>
          </li>
        ))}
      </ol>
      ) : null}

      {creationMode === "auto" && step === 0 ? (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="font-display text-xl text-ink">Auto Generate CMA</h2>
          <label className="block text-sm">Property address
            <input
              className="mt-1 w-full rounded-lg border px-3 py-2"
              value={addressLine}
              placeholder="Street address, unit, or MLS number"
              onChange={(event) => {
                setAddressLine(event.target.value);
                setDiscovery(null);
                setLat("");
                setLng("");
                setLocationNote(null);
                void suggestAddress(event.target.value, { autoResolve: true });
              }}
            />
          </label>
          <AddressChoices hits={hits} places={places} selectedMls={selected?.mlsNumber ?? null} onHit={choose} onPlace={choosePlace} />
          {discoveryCandidates.length > 0 ? (
            <div>
              <p className="text-xs uppercase tracking-wide text-[#1c1917]/50">Choose the unit</p>
              <ul className="mt-2 space-y-2">
                {discoveryCandidates.map((candidate) => (
                  <li key={candidate.mlsNumber}>
                    <button type="button" className="w-full rounded-xl border border-[#1c1917]/10 px-3 py-3 text-left" onClick={() => void loadDiscovery({ mls: candidate.mlsNumber })}>
                      <span className="font-medium">{candidate.addressLine}{candidate.unitNumber ? `, unit ${candidate.unitNumber}` : ""}</span>
                      <span className="mt-1 block text-sm text-[#1c1917]/60">{candidate.mlsNumber} · {candidate.status} · {candidate.propertyType}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {discovery ? <DiscoverySummary discovery={discovery} /> : null}
          {discovery?.missingEssential.includes("propertyType") ? (
            <label className="block text-sm">Category is not in the listing record
              <select className="mt-1 w-full rounded-lg border px-3 py-2" value={propertyType} onChange={(event) => setPropertyType(event.target.value as "" | (typeof STUDIO_PROPERTY_TYPES)[number])}>
                <option value="">Choose a category</option>
                {STUDIO_PROPERTY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
          ) : null}
          {!discovery?.city && discovery ? (
            <label className="block text-sm">City
              <input className="mt-1 w-full rounded-lg border px-3 py-2" value={city} onChange={(event) => setCity(event.target.value)} />
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm" onClick={() => setCorrectOpen((open) => !open)}>
              {correctOpen ? "Hide corrections" : "Correct a detail"}
            </button>
            <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm" onClick={() => setAdvancedOpen((open) => !open)}>
              {advancedOpen ? "Hide advanced search settings" : "Advanced search settings"}
            </button>
          </div>
          {correctOpen ? (
            <div className="grid gap-3 md:grid-cols-2">
              <p className="md:col-span-2 text-sm text-ink/60">A correction is saved on this CMA only. The MLS record stays unchanged.</p>
              <label className="text-sm">Category
                <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={propertyType} onChange={(event) => setPropertyType(event.target.value as "" | (typeof STUDIO_PROPERTY_TYPES)[number])}>
                  <option value="">Choose</option>
                  {STUDIO_PROPERTY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <label className="text-sm">Bedrooms<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={beds} onChange={(event) => setBeds(event.target.value)} /></label>
              <label className="text-sm">Bathrooms<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={baths} onChange={(event) => setBaths(event.target.value)} /></label>
              <label className="text-sm">Living area sqft<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={sqft} onChange={(event) => setSqft(event.target.value)} /></label>
              <label className="text-sm">Year built<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={yearBuilt} onChange={(event) => setYearBuilt(event.target.value)} /></label>
              <label className="text-sm">Parking<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={parking} onChange={(event) => setParking(event.target.value)} /></label>
            </div>
          ) : null}
          {advancedOpen ? (
            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm">Search radius km<input className="mt-1 w-full rounded-lg border px-3 py-2" value={radiusKm} onChange={(event) => setRadiusKm(event.target.value)} /></label>
              <label className="text-sm">Sold within days<input className="mt-1 w-full rounded-lg border px-3 py-2" value={soldDays} onChange={(event) => setSoldDays(event.target.value)} /></label>
              <label className="text-sm">Comparable count<input className="mt-1 w-full rounded-lg border px-3 py-2" value={soldLimit} onChange={(event) => setSoldLimit(event.target.value)} /></label>
              <label className="flex items-end gap-2 text-sm"><input type="checkbox" checked={expand} onChange={(event) => setExpand(event.target.checked)} /> Allow search expansion</label>
              <label className="flex items-end gap-2 text-sm"><input type="checkbox" checked={competitionOn} onChange={(event) => setCompetitionOn(event.target.checked)} /> Include active and conditional competition</label>
              <label className="text-sm">Area
                <select className="mt-1 rounded-lg border px-3 py-2" value={searchMode} onChange={(event) => setSearchMode(event.target.value as "radius" | "polygon")}>
                  <option value="radius">Radius</option>
                  <option value="polygon">Drawn boundary</option>
                </select>
              </label>
            </div>
          ) : null}
          <button
            type="button"
            className="rounded-lg bg-canopy px-4 py-2 text-white disabled:opacity-40"
            disabled={pending || !discovery || !propertyType || lat.trim() === ""}
            onClick={() => void generateCma()}
          >
            Generate CMA
          </button>
          {draftId && !discovery?.photos.length ? (
            <SubjectPhotos draftId={draftId} updatedAt={updatedAt} photos={photos} onPhotos={setPhotos} onRevision={setUpdatedAt} onMessage={setMessage} />
          ) : null}
        </section>
      ) : null}

      {creationMode === "manual" && step === 0 ? (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xl text-[#1c1917]">Choose the subject property</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["MLS", "Search MLS", "Active and historical listings"],
                ["HISTORICAL", "Search by address", "A previous listing, if one exists"],
                ["MANUAL", "Add manually", "Never written into the MLS inventory"],
              ] as const
            ).map(([value, title, copy]) => (
              <button
                key={value}
                type="button"
                className={`rounded-xl border p-4 text-left ${origin === value ? "border-[#0f766e] bg-[#f0fdfa]" : "border-[#1c1917]/10"}`}
                onClick={() => {
                  setOrigin(value);
                  setSelected(null);
                }}
              >
                <span className="block font-medium">{title}</span>
                <span className="mt-1 block text-sm text-[#1c1917]/60">{copy}</span>
              </button>
            ))}
          </div>
          {origin === "MANUAL" ? (
            <p className="text-sm text-[#1c1917]/70">Continue to enter the homeowner or agent-observed details.</p>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input className="min-w-0 flex-1 rounded-lg border border-[#1c1917]/15 px-3 py-2" value={query} placeholder="MLS number, street, or postal code" onChange={(event) => setQuery(event.target.value)} />
              <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-white" onClick={() => void searchProperties()}>Search</button>
            </div>
          )}
          <ul className="space-y-2">
            {hits.map((hit) => (
              <li key={hit.mlsNumber}>
                <button type="button" className={`w-full rounded-xl border px-3 py-3 text-left ${selected?.mlsNumber === hit.mlsNumber ? "border-[#0f766e]" : "border-[#1c1917]/10"}`} onClick={() => choose(hit)}>
                  <span className="font-medium">{hit.addressLine}, {hit.city}</span>
                  <span className="mt-1 block text-sm text-[#1c1917]/60">
                    {hit.mlsNumber} · {hit.status}
                    {hit.status === "SOLD" && hit.soldPrice != null ? ` · Sold ${money(hit.soldPrice)}` : ` · Asking ${money(hit.listPrice)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {creationMode === "manual" && step === 0 && (origin === "MANUAL" || selected) ? (
        <section className="grid gap-4 rounded-2xl bg-white p-5 shadow-sm md:grid-cols-2">
          <label className="text-sm">Address<input className="mt-1 w-full rounded-lg border px-3 py-2" value={addressLine} onChange={(event) => { setAddressLine(event.target.value); setLat(""); setLng(""); setLocationNote(null); void suggestAddress(event.target.value); }} /></label>
          <AddressChoices hits={hits} places={places} selectedMls={selected?.mlsNumber ?? null} onHit={choose} onPlace={choosePlace} />
          <label className="text-sm">City<input className="mt-1 w-full rounded-lg border px-3 py-2" value={city} onChange={(event) => setCity(event.target.value)} /></label>
          <label className="text-sm">Category
            <select className="mt-1 w-full rounded-lg border px-3 py-2" value={propertyType} onChange={(event) => setPropertyType(event.target.value as "" | (typeof STUDIO_PROPERTY_TYPES)[number])}>
              <option value="">Choose a category</option>
              {STUDIO_PROPERTY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label className="text-sm">Bedrooms<input className="mt-1 w-full rounded-lg border px-3 py-2" value={beds} placeholder="Unknown" onChange={(event) => setBeds(event.target.value)} /></label>
          <label className="text-sm">Bathrooms<input className="mt-1 w-full rounded-lg border px-3 py-2" value={baths} placeholder="Unknown" onChange={(event) => setBaths(event.target.value)} /></label>
          <label className="text-sm">Living area sqft<input className="mt-1 w-full rounded-lg border px-3 py-2" value={sqft} placeholder="Unknown" onChange={(event) => setSqft(event.target.value)} /></label>
          <label className="text-sm">Lot dimensions<input className="mt-1 w-full rounded-lg border px-3 py-2" value={lotSize} placeholder="Unknown" onChange={(event) => setLotSize(event.target.value)} /></label>
          <label className="text-sm">Garage<input className="mt-1 w-full rounded-lg border px-3 py-2" value={garage} placeholder="Unknown" onChange={(event) => setGarage(event.target.value)} /></label>
          <label className="text-sm">Parking spaces<input className="mt-1 w-full rounded-lg border px-3 py-2" value={parking} placeholder="Unknown" onChange={(event) => setParking(event.target.value)} /></label>
          <label className="text-sm">Year built<input className="mt-1 w-full rounded-lg border px-3 py-2" value={yearBuilt} placeholder="Unknown" onChange={(event) => setYearBuilt(event.target.value)} /></label>
          <label className="text-sm md:col-span-2">Features<textarea className="mt-1 w-full rounded-lg border px-3 py-2" rows={2} value={features} placeholder="Unknown" onChange={(event) => setFeatures(event.target.value)} /></label>
          <label className="text-sm md:col-span-2">Condition<textarea className="mt-1 w-full rounded-lg border px-3 py-2" rows={2} value={conditionNote} placeholder="Unknown" onChange={(event) => setConditionNote(event.target.value)} /></label>
          <label className="text-sm md:col-span-2">Agent notes<textarea className="mt-1 w-full rounded-lg border px-3 py-2" rows={2} value={agentNotes} onChange={(event) => setAgentNotes(event.target.value)} /></label>
          {locationNote ? <p className="md:col-span-2 text-sm text-[#1c1917]/70">{locationNote}</p> : (
            <p className="md:col-span-2 text-sm text-[#1c1917]/70">Location comes from the MLS match or the address directory. It is not typed in.</p>
          )}
          <div className="flex items-end gap-2">
            <button type="button" className="rounded-lg border px-4 py-2" onClick={() => setStep(0)}>Back</button>
            <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-white" disabled={pending} onClick={() => void saveDraft()}>Save draft</button>
          </div>
          {draftId ? <SubjectPhotos draftId={draftId} updatedAt={updatedAt} photos={photos} onPhotos={setPhotos} onRevision={setUpdatedAt} onMessage={setMessage} /> : null}
        </section>
      ) : null}

      {showWorkflow && (step === 2 || step === 3) && !draftId ? (
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xl text-[#1c1917]">Comparables</h2>
          <p className="mt-2 text-sm text-[#1c1917]/70">Save the subject draft before searching. A manual property is not added to the MLS inventory.</p>
        </section>
      ) : null}

      {showWorkflow && (step === 2 || step === 3) && draftId ? (
        <section className="min-w-0 space-y-3 rounded-2xl border border-line bg-surface p-3 shadow-sm sm:p-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            <label className="min-w-0 text-xs text-ink/70">Radius km<input className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-sm" value={radiusKm} onChange={(event) => setRadiusKm(event.target.value)} /></label>
            <label className="min-w-0 text-xs text-ink/70">Sold within days<input className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-sm" value={soldDays} onChange={(event) => setSoldDays(event.target.value)} /></label>
            <label className="min-w-0 text-xs text-ink/70">Count<input className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-sm" value={soldLimit} onChange={(event) => setSoldLimit(event.target.value)} /></label>
            <label className="min-w-0 text-xs text-ink/70">Area
              <select className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-sm" value={searchMode} onChange={(event) => setSearchMode(event.target.value as "radius" | "polygon")}>
                <option value="radius">Radius</option>
                <option value="polygon">Drawn boundary</option>
              </select>
            </label>
            <label className="min-w-0 text-xs text-ink/70">Category
              <select className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-sm" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                <option value="ALL">All</option>
                {STUDIO_PROPERTY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-xs text-ink/70">Minimum beds<input className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-sm" value={minBeds} placeholder="Any" onChange={(event) => setMinBeds(event.target.value)} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={expand} onChange={(event) => setExpand(event.target.checked)} /> Allow expansion</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={competitionOn} onChange={(event) => setCompetitionOn(event.target.checked)} /> Include competition</label>
            {searchMode === "polygon" ? (
              <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm" onClick={() => setRing([])}>Clear boundary</button>
            ) : null}
            <button type="button" className="rounded-lg bg-canopy px-4 py-2 text-white" onClick={() => void findComps()}>Find comparables</button>
          </div>
          {searchMode === "polygon" ? <p className="text-xs text-ink/60">Click the map to add points. Drag a point to move it. Three points are required.</p> : null}
          {expansion ? <p className="break-words text-sm text-ink/70">{expansion}</p> : null}
          {Number.isFinite(Number(lat)) ? (
            <CmaRadiusMap
              lat={Number(lat)}
              lng={Number(lng)}
              mode={searchMode}
              ring={ring}
              onRingChange={setRing}
              onToggle={toggleComp}
              markers={pool.flatMap((comp) => {
                const latitude = comp.property.lat;
                const longitude = comp.property.lng;
                if (
                  latitude == null ||
                  longitude == null ||
                  !Number.isFinite(latitude) ||
                  !Number.isFinite(longitude)
                ) {
                  return [];
                }
                return [{
                  lat: latitude,
                  lng: longitude,
                  role: comp.role,
                  label: `${comp.role} ${comp.property.addressLine}`,
                  mlsNumber: comp.mlsNumber,
                  selected: comps.some((item) => item.mlsNumber === comp.mlsNumber),
                }];
              })}
            />
          ) : null}
          <ComparableTabs
            tab={compTab}
            onTab={setCompTab}
            sold={sold}
            active={activeCompetition}
            conditional={conditionalCompetition}
            selected={new Set(comps.map((comp) => comp.mlsNumber))}
            onToggle={toggleComp}
          />
          <button type="button" className="rounded-lg bg-[#1c1917] px-4 py-2 text-white" onClick={() => setStep(3)}>Review adjustments</button>
        </section>
      ) : null}

      {showWorkflow && (step === 2 || step === 3) ? (
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          {comps.map((comp, index) => (
            <article key={comp.mlsNumber} className="rounded-xl border border-[#1c1917]/10 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{comp.property.addressLine}</p>
                  {comp.source === "AGENT" ? <p className="text-xs text-[#0f766e]">Agent-provided. Not an MLS record.</p> : null}
                  <p className="text-sm text-[#1c1917]/60">
                    {comp.role === "SOLD"
                      ? soldEvidencePrice(comp) != null
                        ? `Sold ${money(soldEvidencePrice(comp))}`
                        : "Sold price unavailable"
                      : `Asking ${money(comp.property.listPrice)}`}
                    {comp.distanceKm == null ? "" : ` · ${comp.distanceKm} km`}
                  </p>
                </div>
                <button type="button" className="text-sm text-[#0f766e]" onClick={() => setComps(comps.filter((_, item) => item !== index))}>Remove</button>
              </div>
              {comp.role === "SOLD" ? (
                <div className="mt-3 grid gap-2 md:grid-cols-2">
                  <input className="rounded-lg border px-3 py-2 text-sm" placeholder="Adjustment dollars" value={comp.adjustmentAmount ?? ""} onChange={(event) => {
                    const raw = event.target.value.trim();
                    const next = [...comps];
                    if (raw === "") {
                      next[index] = { ...comp, adjustmentAmount: undefined };
                      setComps(next);
                      return;
                    }
                    const negative = raw.startsWith("-");
                    const parsed = parseCadAmount(negative ? raw.slice(1) : raw.replace(/^\+/, ""));
                    if (!parsed.ok || parsed.amount == null) return;
                    next[index] = { ...comp, adjustmentAmount: negative ? -parsed.amount : parsed.amount };
                    setComps(next);
                  }} />
                  <input className="rounded-lg border px-3 py-2 text-sm" placeholder="Reason required" value={comp.adjustmentReason ?? ""} onChange={(event) => {
                    const next = [...comps];
                    next[index] = { ...comp, adjustmentReason: event.target.value };
                    setComps(next);
                  }} />
                </div>
              ) : null}
            </article>
          ))}
          {removed.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">Removed comparables</p>
              {removed.map((comp) => (
                <div key={comp.mlsNumber} className="flex items-center justify-between gap-3 text-sm">
                  <span>{comp.property.addressLine}{comp.source === "AGENT" ? " · Agent-provided" : ""}</span>
                  <button type="button" className="text-[#0f766e]" onClick={() => toggleComp(comp.mlsNumber)}>Restore</button>
                </div>
              ))}
            </div>
          ) : null}
          <div className="grid gap-2 rounded-xl border border-dashed border-[#1c1917]/20 p-3 md:grid-cols-2">
            <p className="md:col-span-2 text-sm font-medium">Add an agent-provided comparable</p>
            <p className="md:col-span-2 text-xs text-[#1c1917]/60">Use this only when you have the transaction information. It stays on this report and is not written into MLS inventory.</p>
            <input className="rounded-lg border px-3 py-2 text-sm" placeholder="Address" value={manualAddress} onChange={(event) => setManualAddress(event.target.value)} />
            <input className="rounded-lg border px-3 py-2 text-sm" placeholder="City" value={manualCity} onChange={(event) => setManualCity(event.target.value)} />
            <select className="rounded-lg border px-3 py-2 text-sm" value={manualRole} onChange={(event) => setManualRole(event.target.value as "SOLD" | "ACTIVE" | "CONDITIONAL")}>
              <option value="SOLD">Sold</option>
              <option value="ACTIVE">Active</option>
              <option value="CONDITIONAL">Conditional</option>
            </select>
            <input className="rounded-lg border px-3 py-2 text-sm" placeholder="Recorded sold price" value={manualSold} onChange={(event) => setManualSold(event.target.value)} />
            <input className="rounded-lg border px-3 py-2 text-sm" placeholder="Asking price" value={manualList} onChange={(event) => setManualList(event.target.value)} />
            <input className="rounded-lg border px-3 py-2 text-sm md:col-span-2" placeholder="Where this information came from" value={manualNote} onChange={(event) => setManualNote(event.target.value)} />
            <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={addAgentComparable}>Add comparable</button>
          </div>
          <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-white" onClick={() => { void (async () => { const saved = await saveEdits(); if (saved) setStep(4); })(); }}>Save and price</button>
        </section>
      ) : null}

      {showWorkflow && step === 4 ? (
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-3 shadow-sm sm:p-4">
          <h2 className="font-display text-xl text-ink">Valuation</h2>
          {evidence.quality === "INSUFFICIENT" ? (
            <p className="rounded-xl bg-mist p-3 text-sm">{evidence.note} You can still record a recommendation.</p>
          ) : (
            <div className="rounded-xl bg-canopy px-4 py-3 text-white">
              <p className="text-[10px] uppercase tracking-[0.16em] text-white/75">Indicated range</p>
              <p className="mt-1 font-display text-2xl sm:text-3xl">{money(evidence.indicatedLow)} – {money(evidence.indicatedHigh)}</p>
              <p className="mt-1 text-sm text-white/80">{evidence.quality} evidence · {evidence.soldCount} sold</p>
            </div>
          )}
          {evidence.quality !== "INSUFFICIENT" ? (
            <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Stat label="Actual median" value={money(evidence.median)} />
              <Stat label="Actual range" value={evidence.low != null && evidence.high != null ? `${money(evidence.low)} – ${money(evidence.high)}` : "—"} />
              <Stat label="Adjusted median" value={money(evidence.adjustedMedian)} />
              <Stat label="Adjusted range" value={evidence.adjustedLow != null && evidence.adjustedHigh != null ? `${money(evidence.adjustedLow)} – ${money(evidence.adjustedHigh)}` : "—"} />
              <Stat label="Sold per sq ft" value={evidence.pricePerSqft != null ? money(evidence.pricePerSqft) : "—"} />
              <Stat label="Recommended" value={priceLabel(price)} />
            </dl>
          ) : null}
          {evidence.note ? <p className="text-sm text-ink/70">{evidence.note}</p> : null}
          {priceRelationship ? <p className="text-sm text-ink">{priceRelationship}</p> : null}
          <div className="grid gap-2 lg:grid-cols-[12rem_minmax(0,1fr)]">
            <label className="block text-sm">Recommended list price
              <input
                className="mt-1 w-full rounded-lg border border-line px-3 py-2"
                inputMode="decimal"
                value={price}
                placeholder="725,000"
                onChange={(event) => setPrice(event.target.value)}
                onBlur={() => {
                  const parsed = parseCadAmount(price);
                  if (!parsed.ok) setMessage(parsed.message);
                  else if (parsed.amount != null) setPrice(String(parsed.amount));
                }}
              />
            </label>
            <label className="block text-sm">Reasoning
              <textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
          </div>
          <button type="button" className="rounded-lg bg-canopy px-4 py-2 text-white" onClick={() => { void (async () => { const saved = await saveEdits(); if (saved) setStep(5); })(); }}>Save and preview</button>
        </section>
      ) : null}

      {showWorkflow && step >= 5 && draftId ? (
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl text-ink">Report</h2>
            <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm" onClick={() => setPreviewFull(true)}>Full screen</button>
          </div>
          <p className="text-sm text-ink/70">
            Preview, print, and download use the approved report. Page count follows the content. Recommendation: {priceLabel(price)}.
          </p>
          <CmaReportAppearance
            workspaceColor={workspaceColor}
            neutralFallback={neutralFallback}
            reportColor={reportColor}
            agentDefault={agentDefaultColor}
            pending={pending}
            onApply={saveAppearance}
          />
          <iframe
            key={previewRevision}
            title="CMA report preview"
            className="mx-auto h-[40rem] w-full max-w-[8.5in] rounded-xl border border-line bg-[#e7e5e4] sm:h-[46rem]"
            src={`/api/agent/cma/studio/${draftId}/print?rev=${previewRevision}`}
          />
          {previewFull ? (
            <div className="fixed inset-0 z-[80] flex flex-col bg-ink/80 p-3 sm:p-6">
              <div className="mb-2 flex justify-end">
                <button type="button" className="rounded-lg bg-surface px-3 py-2 text-sm" onClick={() => setPreviewFull(false)}>Close</button>
              </div>
              <iframe title="CMA report full screen" className="min-h-0 w-full flex-1 rounded-xl bg-[#e7e5e4]" src={`/api/agent/cma/studio/${draftId}/print?rev=${previewRevision}`} />
            </div>
          ) : null}
        </section>
      ) : null}

      {showWorkflow && step >= 5 && !token ? (
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xl text-[#1c1917]">Deliver</h2>
          <p className="mt-2 text-sm text-[#1c1917]/70">{delivery.shareBlock}</p>
        </section>
      ) : null}

      {showWorkflow && step >= 5 && token ? (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xl">Deliver</h2>
          <div className="rounded-xl border border-[#1c1917]/10 p-4">
            <h3 className="font-medium">Download / Print PDF</h3>
            <p className="mt-1 text-sm text-[#1c1917]/70">This stays on this device. A lead is not required.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a className="rounded-lg border px-4 py-2 text-sm" href={`/api/agent/cma/studio/${draftId}/print?print=1`} target="_blank" rel="noreferrer">Print</a>
              <a className="rounded-lg border px-4 py-2 text-sm" href={`/api/agent/cma/studio/${draftId}/pdf`}>Download PDF</a>
            </div>
          </div>
          <div className="rounded-xl border border-[#1c1917]/10 p-4">
            <h3 className="font-medium">Invite Client to View CMA</h3>
            <p className="mt-1 text-sm text-[#1c1917]/70">The client signs in, verifies their email, and accepts the current VOW terms. The link expires in seven days.</p>
            <button type="button" className="mt-3 rounded-lg bg-[#1c1917] px-4 py-2 text-sm text-white" onClick={() => { setInviteOpen(true); void loadEvents(); }}>
              {inviteOpen ? "Client invitation" : "Invite a client"}
            </button>
          </div>
          {inviteOpen ? (
          <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg border px-4 py-2 text-sm"
              disabled={!leadId || pending}
              onClick={() => void setShareState("revoke")}
            >
              Revoke invitation
            </button>
            <button
              type="button"
              className="rounded-lg border px-4 py-2 text-sm"
              disabled={!leadId || pending}
              onClick={() => void sendInvitation("link", true)}
            >
              Renew access
            </button>
          </div>
          {shareRevoked ? <p className="text-sm">The invitation is revoked. This draft remains available to you.</p> : null}
          {invitationExpiresAt ? <p className="text-sm text-[#1c1917]/60">Invitation expires {new Date(invitationExpiresAt).toLocaleString()}.</p> : null}
          <label className="block text-sm">Recipient name on the PDF (optional)
            <input className="mt-1 w-full rounded-lg border px-3 py-2" value={recipientName} onChange={(event) => setRecipientName(event.target.value)} />
          </label>
          <div className="flex gap-2">
            <input className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="Search an existing lead" value={clientQuery} onChange={(event) => setClientQuery(event.target.value)} />
            <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-sm text-white" onClick={() => void searchClients()}>Find lead</button>
          </div>
          {clientStatus === "loading" ? <p className="text-sm text-[#1c1917]/60">Searching leads…</p> : null}
          {clientStatus === "empty" ? <p className="text-sm text-[#1c1917]/60">No lead matched that search.</p> : null}
          {clientStatus === "results" && leadId ? <p className="text-sm text-[#0f766e]">Lead selected.</p> : null}
          <ul className="space-y-2 text-sm">
            {clients.map((client) => (
              <li key={client.id}>
                <button type="button" className="rounded-lg border px-3 py-2" onClick={() => { setLeadId(client.id); setRecipientName(client.name ?? recipientName); setMessage(`Lead selected: ${client.name ?? client.phone ?? client.email ?? "lead"}`); }}>
                  {client.name ?? "Unnamed"} · {client.email ?? client.phone ?? "No email"}
                </button>
              </li>
            ))}
          </ul>
          <div className="space-y-2 rounded-xl bg-[#f7f5f1] p-3">
            <p className="text-sm font-medium">New prospective lead</p>
            <input className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="Name" value={newLeadName} onChange={(event) => setNewLeadName(event.target.value)} />
            <input className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="Email (optional if phone is set)" value={newLeadEmail} onChange={(event) => setNewLeadEmail(event.target.value)} />
            <input className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="Phone (optional if email is set)" value={newLeadPhone} onChange={(event) => setNewLeadPhone(event.target.value)} />
            <input className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="Property address (optional)" value={newLeadAddress} onChange={(event) => setNewLeadAddress(event.target.value)} />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={newLeadAttested} onChange={(event) => setNewLeadAttested(event.target.checked)} />
              <span>{LEAD_ATTESTATION}</span>
            </label>
            <button type="button" className="rounded-lg border px-4 py-2 text-sm" disabled={pending} onClick={() => void createProspect()}>Create prospective lead</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-sm text-white disabled:opacity-40" disabled={!delivery.canEmail || pending} onClick={() => void sendInvitation("email")}>Email invitation</button>
            <button type="button" className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40" disabled={!delivery.canShare || pending} onClick={() => void sendInvitation("sms")}>SMS</button>
            <button type="button" className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40" disabled={!delivery.canShare || pending} onClick={() => void sendInvitation("whatsapp")}>WhatsApp</button>
            <button type="button" className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40" disabled={!delivery.canShare || pending} onClick={() => void sendInvitation("chat")}>CRM chat</button>
            <button type="button" className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40" disabled={!delivery.canShare || pending} onClick={() => void sendInvitation("link")}>Copy secure link</button>
          </div>
          {delivery.shareBlock ? <p className="text-sm text-[#1c1917]/60">{delivery.shareBlock}</p> : null}
          <p className="text-sm text-[#1c1917]/60">Invitations last seven days, contain no sold prices, and do not attach the PDF. You distribute a downloaded PDF yourself.</p>
          {events.length > 0 ? (
            <ul className="space-y-1 text-sm text-[#1c1917]/70">
              {events.map((event) => (
                <li key={`${event.action}-${event.createdAt}`}>{event.summary}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[#1c1917]/50">No engagement recorded yet.</p>
          )}
          </div>
          ) : null}
        </section>
      ) : null}

      {message ? <p className="text-sm text-[#1c1917]/70">{message}</p> : null}
      {pending ? <p className="text-sm text-[#1c1917]/50">Working…</p> : null}
    </div>
  );
}

function AddressChoices({
  hits,
  places,
  selectedMls,
  onHit,
  onPlace,
}: {
  hits: Hit[];
  places: PlaceHit[];
  selectedMls: string | null;
  onHit: (hit: Hit) => void;
  onPlace: (place: PlaceHit) => void;
}) {
  if (hits.length === 0 && places.length === 0) return null;
  return (
    <div className="md:col-span-2 space-y-3">
      {hits.length > 0 ? (
        <div>
          <p className="text-xs uppercase tracking-wide text-[#1c1917]/50">MLS records</p>
          <ul className="mt-2 space-y-2">
            {hits.map((hit) => (
              <li key={hit.mlsNumber}>
                <button type="button" className={`w-full rounded-xl border px-3 py-3 text-left ${selectedMls === hit.mlsNumber ? "border-[#0f766e] bg-[#f0fdfa]" : "border-[#1c1917]/10"}`} onClick={() => onHit(hit)}>
                  <span className="font-medium">{hit.addressLine}, {hit.city}</span>
                  <span className="mt-1 block text-sm text-[#1c1917]/60">
                    {hit.mlsNumber} · {hit.status} · {hit.propertyType}
                    {hit.status === "SOLD" && hit.soldPrice != null ? ` · Sold ${money(hit.soldPrice)}` : ` · Asking ${money(hit.listPrice)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {places.length > 0 ? (
        <div>
          <p className="text-xs uppercase tracking-wide text-[#1c1917]/50">Address directory · OpenStreetMap</p>
          <ul className="mt-2 space-y-2">
            {places.map((place) => (
              <li key={`${place.label}-${place.city ?? ""}`}>
                <button type="button" className="w-full rounded-xl border border-[#1c1917]/10 px-3 py-3 text-left" onClick={() => onPlace(place)}>
                  <span className="font-medium">{place.label}</span>
                  <span className="mt-1 block text-sm text-[#1c1917]/60">{place.subtitle || place.city || "Unlisted address"}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function ComparableTabs({
  tab,
  onTab,
  sold,
  active,
  conditional,
  selected,
  onToggle,
}: {
  tab: "SOLD" | "ACTIVE" | "CONDITIONAL";
  onTab: (tab: "SOLD" | "ACTIVE" | "CONDITIONAL") => void;
  sold: CmaSelectedComp[];
  active: CmaSelectedComp[];
  conditional: CmaSelectedComp[];
  selected: Set<string>;
  onToggle: (mlsNumber: string) => void;
}) {
  const tabs = [
    ["SOLD", "Sold", sold],
    ["ACTIVE", "Available", active],
    ["CONDITIONAL", "Conditional", conditional],
  ] as const;
  const items = tab === "SOLD" ? sold : tab === "ACTIVE" ? active : conditional;
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-3 gap-1">
        {tabs.map(([id, label, rows]) => (
          <button
            key={id}
            type="button"
            className={`min-w-0 rounded-lg px-2 py-2 text-xs sm:text-sm ${tab === id ? "bg-ink text-white" : "bg-mist text-ink/70"}`}
            onClick={() => onTab(id)}
          >
            <span className="block whitespace-normal leading-tight">{label}</span>
            <span className="block text-[10px]">{rows.length}</span>
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-ink/50">None in this search.</p>
      ) : (
        <ul className="mt-3 grid gap-2 xl:grid-cols-2">
          {items.map((comp) => (
            <li key={comp.mlsNumber}>
              <CompCard comp={comp} included={selected.has(comp.mlsNumber)} onToggle={onToggle} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CompCard({
  comp,
  included,
  onToggle,
}: {
  comp: CmaSelectedComp;
  included: boolean;
  onToggle: (mlsNumber: string) => void;
}) {
  const soldPrice = comp.role === "SOLD" ? comp.property.soldPrice : null;
  const price =
    comp.role === "SOLD"
      ? soldPrice
        ? money(soldPrice)
        : "Sold price unavailable"
      : money(comp.property.listPrice);
  const when = comp.property.soldAt?.slice(0, 10) ?? comp.property.listedAt?.slice(0, 10) ?? null;
  return (
    <article className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex min-w-0 gap-3 p-3">
        {comp.property.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={comp.property.coverImageUrl} alt="" className="h-24 w-28 shrink-0 rounded-lg object-cover" />
        ) : (
          <div className="flex h-24 w-28 shrink-0 items-center justify-center rounded-lg bg-mist px-2 text-center text-[10px] leading-tight text-ink/45">
            No photograph
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="font-display text-lg leading-tight text-canopy-deep">{price}</p>
            <span className="shrink-0 rounded-full bg-mist px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink/70">
              {comp.property.status}
            </span>
          </div>
          <p className="mt-1 truncate text-sm font-medium text-ink">{comp.property.addressLine}</p>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink/70">
            <span>{recordedCount(comp.property.beds, "bd")}</span>
            <span>{recordedCount(comp.property.baths, "ba")}</span>
            <span>{recordedArea(comp.property.sqft)}</span>
          </p>
          <p className="mt-1 truncate text-xs text-ink/55">
            {comp.distanceKm == null ? "Distance not recorded" : `${comp.distanceKm.toFixed(1)} km`}
            {when ? ` · ${when}` : ""}
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
        <button type="button" className="text-sm font-medium text-canopy" onClick={() => onToggle(comp.mlsNumber)}>
          {included ? "Exclude" : "Include"}
        </button>
        <details className="min-w-0 text-sm text-ink/70">
          <summary className="cursor-pointer text-ink/70">Details</summary>
          <div className="mt-2 space-y-1 break-words text-xs">
            {comp.source === "AGENT" ? <p>Agent-provided. Not an MLS record.</p> : <p>{comp.mlsNumber}</p>}
            {comp.property.brokerageName ? <p>Listing brokerage {comp.property.brokerageName}</p> : null}
            <p>{comp.property.daysOnMarket} days on market · Similarity {comp.score}</p>
            {comp.reasons.slice(0, 3).map((reason) => <p key={reason}>{reason}</p>)}
            {comp.negativeReasons.slice(0, 2).map((reason) => <p key={reason}>{reason}</p>)}
          </div>
        </details>
      </div>
    </article>
  );
}

function DiscoverySummary({ discovery }: { discovery: DiscoveryView }) {
  const known = discovery.fields.filter((field) => field.value);
  return (
    <article className="overflow-hidden rounded-xl border border-line">
      {discovery.photos[0] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={discovery.photos[0]} alt="" className="h-36 w-full object-cover sm:h-44" />
      ) : null}
      <div className="space-y-2 p-3">
        <div className="min-w-0">
          <h3 className="truncate font-display text-lg text-ink">{discovery.addressLine}</h3>
          <p className="truncate text-sm text-ink/60">
            {discovery.city}
            {discovery.community ? ` · ${discovery.community}` : ""}
          </p>
        </div>
        {known.some((field) => field.label !== "Neighbourhood") ? (
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-ink">
            {known
              .filter((field) => field.label !== "Neighbourhood")
              .map((field) => (
                <li key={field.label}>
                  <span className="text-ink/50">{specLabel(field.label)} </span>
                  {field.value}
                </li>
              ))}
          </ul>
        ) : null}
        {discovery.missingEssential.length > 0 ? (
          <p className="text-sm text-ink/70">Still needed: {discovery.missingEssential.join(", ")}</p>
        ) : null}
        {discovery.location.quality !== "mls" ? (
          <p className="break-words text-xs text-ink/60">{discovery.location.note}</p>
        ) : null}
        {known.length > 0 ? (
          <details className="text-sm">
            <summary className="cursor-pointer text-ink/70">Sources</summary>
            <ul className="mt-1 space-y-1 text-xs text-ink/70">
              {known.map((field) => (
                <li key={field.label}>
                  {field.label}: {field.value}
                  {field.source === "current" ? " · MLS" : field.source === "historical" ? " · Historical MLS" : ""}
                  {field.detail ? ` · ${field.detail}` : ""}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {discovery.history.length > 0 ? (
          <details className="text-sm">
            <summary className="cursor-pointer text-ink/70">Listing history</summary>
            <ul className="mt-1 space-y-1 text-xs text-ink/70">
              {discovery.history.map((item) => (
                <li key={item.mlsNumber}>
                  {item.cycle === "current" ? "MLS" : "Historical MLS"} · {item.mlsNumber} · {item.status}
                  {item.soldPrice != null ? ` · Sold ${money(item.soldPrice)}` : item.listPrice != null ? ` · Asking ${money(item.listPrice)}` : ""}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </article>
  );
}

function specLabel(label: string): string {
  switch (label) {
    case "Category":
      return "Type";
    case "Bedrooms":
      return "Beds";
    case "Bathrooms":
      return "Baths";
    case "Living area":
      return "Living area";
    case "Year built":
      return "Year";
    case "Parking":
      return "Parking";
    default:
      return label;
  }
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#f7f5f1] p-3">
      <dt className="text-xs uppercase tracking-wide text-[#1c1917]/50">{label}</dt>
      <dd className="mt-1 text-lg">{value}</dd>
    </div>
  );
}

function SubjectPhotos({
  draftId,
  updatedAt,
  photos,
  onPhotos,
  onRevision,
  onMessage,
}: {
  draftId: string;
  updatedAt: string | null;
  photos: Array<{ id: string; cover: boolean }>;
  onPhotos: (photos: Array<{ id: string; cover: boolean }>) => void;
  onRevision: (updatedAt: string) => void;
  onMessage: (message: string) => void;
}) {
  async function upload(file: File) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob || !updatedAt) {
      onMessage("Save the draft before adding photos.");
      return;
    }
    const res = await fetch(`/api/agent/cma/studio/${draftId}/photos`, {
      method: "POST",
      headers: {
        "Content-Type": "image/jpeg",
        "x-cma-revision": updatedAt,
        "x-photo-width": String(canvas.width),
        "x-photo-height": String(canvas.height),
      },
      body: blob,
    });
    const data = (await res.json()) as { error?: string; updatedAt?: string; photo?: { id: string; cover: boolean } };
    if (!res.ok || !data.updatedAt || !data.photo) {
      onMessage(data.error ?? "The photo could not be saved.");
      return;
    }
    onRevision(data.updatedAt);
    onPhotos([...photos, { id: data.photo.id, cover: data.photo.cover }]);
  }

  async function persist(next: Array<{ id: string; cover: boolean }>, coverId: string) {
    if (!updatedAt) return;
    const res = await fetch(`/api/agent/cma/studio/${draftId}/photos`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedUpdatedAt: updatedAt,
        photoIds: next.map((photo) => photo.id),
        coverId,
      }),
    });
    const data = (await res.json()) as { error?: string; updatedAt?: string; photos?: Array<{ id: string; cover: boolean }> };
    if (!res.ok || !data.updatedAt) {
      onMessage(data.error ?? "The photo order could not be saved.");
      return;
    }
    onRevision(data.updatedAt);
    onPhotos(data.photos ?? next);
  }

  return (
    <div className="space-y-3 md:col-span-2">
      <p className="text-sm font-medium">Subject photos</p>
      <input
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          void (async () => {
            for (const file of files) await upload(file);
          })();
        }}
      />
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {photos.map((photo, index) => (
          <li
            key={photo.id}
            draggable
            onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const from = Number(event.dataTransfer.getData("text/plain"));
              if (!Number.isInteger(from) || from === index) return;
              const next = [...photos];
              const [moved] = next.splice(from, 1);
              if (!moved) return;
              next.splice(index, 0, moved);
              const cover = next.find((item) => item.cover)?.id ?? next[0]?.id;
              if (cover) void persist(next, cover);
            }}
            className="overflow-hidden rounded-lg border border-[#1c1917]/10"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/agent/cma/studio/${draftId}/photos/${photo.id}`} alt="" className="h-24 w-full object-cover" />
            <div className="flex justify-between px-2 py-1 text-xs">
              <button type="button" onClick={() => void persist(photos, photo.id)}>{photo.cover ? "Cover" : "Make cover"}</button>
              <button type="button" onClick={() => {
                if (!updatedAt) return;
                void fetch(`/api/agent/cma/studio/${draftId}/photos?photoId=${photo.id}&expectedUpdatedAt=${encodeURIComponent(updatedAt)}`, { method: "DELETE" })
                  .then(async (res) => {
                    const data = (await res.json()) as { updatedAt?: string; photos?: Array<{ id: string; cover: boolean }>; error?: string };
                    if (!res.ok || !data.updatedAt) {
                      onMessage(data.error ?? "The photo could not be removed.");
                      return;
                    }
                    onRevision(data.updatedAt);
                    onPhotos(data.photos ?? []);
                  });
              }}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
