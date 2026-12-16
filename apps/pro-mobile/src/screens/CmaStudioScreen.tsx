/**
 * Native CMA Studio. Uses the same draft, search, adjustment, and photo
 * contracts as the web studio. Manual subjects are not written to MLS.
 * A production build calls the production API. Staging mode uses staging.
 */

import React, { useEffect, useState } from "react";
import {
  Image,
  Linking,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  launchCamera,
  launchImageLibrary,
  type Asset,
  type ImagePickerResponse,
} from "react-native-image-picker";
import { mobileApiClient } from "../api/client";
import {
  arrayBufferToBase64,
  printCmaPdf,
  saveCmaPdfToDevice,
  shareCmaPdf,
} from "../lib/cma-pdf-native";
import { CmaStudioMap, type CmaMapMarker } from "../components/CmaStudioMap";
import { cmaStudioApiBase, defaultCmaStudioOrigin } from "../lib/cma-studio-api";
import { isDevFlavor, isStagingMode } from "../lib/variant-flags";
import { formatCad, parseCadAmount } from "../../../../src/lib/cma/money";
import { recordedArea, recordedCount } from "../../../../src/lib/cma/recorded-fact";
import { buildAgentComparable } from "../../../../src/lib/cma/studio-manual-comp";
const LEAD_ATTESTATION =
  "I confirm I have documented the applicable permission or lawful basis to contact this lead.";

const STAGES = [
  { label: "Property", step: 0 },
  { label: "Comparables", step: 2 },
  { label: "Valuation", step: 4 },
  { label: "Report & Deliver", step: 5 },
] as const;

type Origin = "MLS" | "HISTORICAL" | "MANUAL";
type SearchMode = "radius" | "polygon";

const PROPERTY_TYPES = [
  "DETACHED",
  "SEMI_DETACHED",
  "TOWNHOUSE",
  "CONDO_TOWNHOUSE",
  "CONDO_APT",
  "MULTIPLEX",
] as const;

type Comp = {
  mlsNumber: string;
  source?: "AUTO" | "AGENT";
  role: "SOLD" | "ACTIVE" | "CONDITIONAL" | string;
  distanceKm: number | null;
  adjustmentAmount?: number;
  adjustmentReason?: string;
  property: {
    addressLine: string;
    city?: string;
    soldPrice: number | null;
    listPrice: number;
    beds: number | null;
    baths?: number | null;
    sqft?: number | null;
    lat?: number | null;
    lng?: number | null;
  };
};

type Valuation = {
  soldCompCount?: number;
  medianSoldPrice?: number | null;
  actualMedianSoldPrice?: number | null;
  observedSoldLow?: number | null;
  observedSoldHigh?: number | null;
  adjustedMedianPrice?: number | null;
  adjustedObservedLow?: number | null;
  adjustedObservedHigh?: number | null;
  weightedIndicatedLow?: number | null;
  weightedIndicatedHigh?: number | null;
  confidence?: string;
};

type DraftPhoto = { id: string; cover: boolean };
type DraftListItem = { id: string; subjectAddress: string | null; city: string; updatedAt: string };

let activeCmaDraftId: string | null = null;

export function CmaStudioScreen({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [creationMode, setCreationMode] = useState<"manual" | "auto" | null>(null);
  const [origin, setOrigin] = useState<Origin>("MANUAL");
  const [propertyType, setPropertyType] = useState("");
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
  const [radiusKm, setRadiusKm] = useState("1.5");
  const [soldDays, setSoldDays] = useState("90");
  const [soldLimit, setSoldLimit] = useState("10");
  const [expand, setExpand] = useState(true);
  const [competitionOn, setCompetitionOn] = useState(true);
  const [searchMode, setSearchMode] = useState<SearchMode>("radius");
  const [ring, setRing] = useState<Array<{ lat: number; lng: number }>>([]);
  const [mlsNumber, setMlsNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [discoveryNote, setDiscoveryNote] = useState<string | null>(null);
  const [discoveryFields, setDiscoveryFields] = useState<Array<{ label: string; value: string | null; source: string }>>([]);
  const [discoveryPhoto, setDiscoveryPhoto] = useState<string | null>(null);
  const [discoveryChoices, setDiscoveryChoices] = useState<Array<{ mlsNumber: string; addressLine: string; unitNumber: string | null; status: string }>>([]);
  const [testOrigin, setTestOrigin] = useState(defaultCmaStudioOrigin(Platform.OS));
  const [draftId, setDraftId] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState("");
  const [newLeadName, setNewLeadName] = useState("");
  const [newLeadEmail, setNewLeadEmail] = useState("");
  const [newLeadPhone, setNewLeadPhone] = useState("");
  const [newLeadAttested, setNewLeadAttested] = useState(false);
  const [comps, setComps] = useState<Comp[]>([]);
  const [pool, setPool] = useState<Comp[]>([]);
  const [analysis, setAnalysis] = useState<Valuation | null>(null);
  const [manualAddress, setManualAddress] = useState("");
  const [manualCity, setManualCity] = useState("");
  const [manualSold, setManualSold] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [savedDrafts, setSavedDrafts] = useState<DraftListItem[]>([]);

  function studioBase(): string | null {
    const decision = cmaStudioApiBase(testOrigin);
    if (!decision.ok) {
      setMessage(decision.reason);
      return null;
    }
    return decision.base;
  }

  async function discoverAddress(mls?: string) {
    const apiBase = studioBase();
    const query = (mls ?? address).trim();
    if (!apiBase || query.length < 3) return;
    const path = mls
      ? `/cma/discover?mls=${encodeURIComponent(mls)}`
      : `/cma/discover?q=${encodeURIComponent(query)}`;
    const res = await mobileApiClient.get<unknown>(path, { apiBase });
    if (!res.ok) {
      setMessage(res.message || "Address lookup is unavailable.");
      return;
    }
    const body = res.data as {
      data?: {
        ambiguous?: boolean;
        candidates?: Array<{ mlsNumber: string; addressLine: string; unitNumber: string | null; status: string }>;
        subject?: {
          origin: Origin;
          mlsNumber: string | null;
          addressLine: string;
          city: string;
          propertyType: string | null;
          beds: number | null;
          baths: number | null;
          sqft: number | null;
          yearBuilt: number | null;
          parkingSpaces: number | null;
          garageType: string | null;
          lotSizeArea: string | null;
          lat: number | null;
          lng: number | null;
          location: { note: string };
          photos: string[];
          fields: Array<{ label: string; value: string | null; source: string }>;
        } | null;
      };
    };
    const result = body.data;
    if (result?.ambiguous && result.candidates?.length) {
      setDiscoveryChoices(result.candidates);
      setDiscoveryNote("More than one property is at this address. Choose the unit.");
      setMessage("Choose the unit before generating.");
      return;
    }
    setDiscoveryChoices([]);
    const subject = result?.subject;
    if (!subject) {
      setMessage("This address is not in MLS inventory, and its location could not be resolved.");
      setDiscoveryNote(null);
      return;
    }
    setAddress(subject.addressLine);
    setCity(subject.city);
    setOrigin(subject.origin);
    setMlsNumber(subject.mlsNumber ?? "");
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
    setDiscoveryNote(subject.location.note);
    setDiscoveryFields(subject.fields);
    setDiscoveryPhoto(subject.photos[0] ?? null);
  }

  async function saveDraft(nextStep = 2, originOverride?: Origin): Promise<{ id: string; updatedAt: string } | null> {
    const apiBase = studioBase();
    if (!apiBase) return null;
    if (!propertyType) {
      setMessage("Choose the property category. An unknown category is not filled in automatically.");
      return null;
    }
    const chosen = originOverride ?? origin;
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (lat.trim() === "" || lng.trim() === "" || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setMessage("Location is unresolved. Match an MLS listing before searching. A blank location is not sent as 0, 0.");
      return null;
    }
    const res = await mobileApiClient.post<{ id?: string; token?: string; updatedAt?: string }>(
      "/cma/draft",
      {
        leadId,
        recipientName: recipientName.trim() || null,
        subject: {
          origin: chosen,
          mlsNumber: chosen === "MANUAL" ? null : mlsNumber.trim(),
          addressLine: address.trim(),
          city: city.trim(),
          propertyType,
          beds: optionalNumber(beds),
          baths: optionalNumber(baths),
          sqft: optionalNumber(sqft),
          lat: latitude,
          lng: longitude,
          yearBuilt: optionalNumber(yearBuilt),
          parkingSpaces: optionalNumber(parking),
          lotSizeArea: lotSize.trim() || null,
          garageType: garage.trim() || null,
          features: features.trim() || null,
          conditionNote: conditionNote.trim() || null,
          agentNotes: agentNotes.trim() || null,
        },
      },
      { apiBase },
    );
    if (!res.ok) {
      setMessage(res.message || "The draft could not be saved.");
      return null;
    }
    const body = res.data as {
      data?: { id?: string; token?: string; updatedAt?: string; shareUrl?: string };
    };
    const saved = body.data;
    if (!saved?.id || !saved.updatedAt) {
      setMessage("The draft could not be saved.");
      return null;
    }
    setDraftId(saved.id);
    setUpdatedAt(saved.updatedAt);
    setToken(saved.token ?? null);
    activeCmaDraftId = saved.id;
    setStep(nextStep);
    setMessage("Draft saved. A manual property stays on this report.");
    return { id: saved.id, updatedAt: saved.updatedAt };
  }

  async function generateCma() {
    const saved = await saveDraft(2);
    if (!saved) return;
    await findComps(saved);
    setStep(2);
    setMessage("Draft prepared. Review the comparables and confirm the recommended price before sharing.");
  }

  async function openDraft(id: string) {
    const apiBase = studioBase();
    if (!apiBase) return;
    const res = await mobileApiClient.get<unknown>(`/cma/${id}`, { apiBase });
    if (!res.ok) {
      if (activeCmaDraftId === id) activeCmaDraftId = null;
      setMessage(res.code === "NOT_FOUND" ? "That draft is no longer available." : res.message || "The draft could not be opened.");
      return;
    }
    const body = res.data as {
      data?: {
        id: string;
        token: string;
        updatedAt: string;
        leadId?: string | null;
        recipientName?: string | null;
        subjectAddress: string | null;
        city: string;
        recommendedListPrice: number | null;
        recommendationNote: string | null;
        subjectSnapshot: {
          origin?: Origin;
          addressLine: string;
          city: string;
          lat: number;
          lng: number;
          mlsNumber: string | null;
          photos?: DraftPhoto[];
          studioSession?: {
            step: number;
            searchMode: SearchMode;
            ring: Array<{ lat: number; lng: number }>;
          };
        } | null;
        selectedComps: { items: Comp[] } | null;
        analysis?: Valuation | null;
      };
    };
    const draft = body.data;
    if (!draft?.subjectSnapshot) {
      setMessage("That draft is no longer available.");
      return;
    }
    activeCmaDraftId = draft.id;
    setDraftId(draft.id);
    setUpdatedAt(draft.updatedAt);
    setToken(draft.token);
    setLeadId(draft.leadId ?? null);
    setRecipientName(draft.recipientName ?? "");
    setAddress(draft.subjectSnapshot.addressLine);
    setCity(draft.subjectSnapshot.city);
    setLat(String(draft.subjectSnapshot.lat));
    setLng(String(draft.subjectSnapshot.lng));
    setMlsNumber(draft.subjectSnapshot.mlsNumber ?? "");
    setOrigin(draft.subjectSnapshot.origin ?? "MANUAL");
    setPhotos(draft.subjectSnapshot.photos ?? []);
    setCreationMode("manual");
    setComps(draft.selectedComps?.items ?? []);
    setPool(draft.selectedComps?.items ?? []);
    setAnalysis(draft.analysis ?? null);
    setPrice(draft.recommendedListPrice == null ? "" : String(draft.recommendedListPrice));
    setNote(draft.recommendationNote ?? "");
    const session = draft.subjectSnapshot.studioSession;
    if (session) {
      setStep(session.step);
      setSearchMode(session.searchMode);
      setRing(session.ring);
    } else {
      setStep((draft.selectedComps?.items.length ?? 0) > 0 ? 3 : 1);
    }
    setMessage("Draft restored.");
  }

  function startNewCma() {
    activeCmaDraftId = null;
    setDraftId(null);
    setUpdatedAt(null);
    setToken(null);
    setCreationMode(null);
    setStep(0);
    setPropertyType("");
    setAddress("");
    setCity("");
    setLat("");
    setLng("");
    setPhotos([]);
    setComps([]);
    setRing([]);
    setPrice("");
    setNote("");
    setMessage("Started a new CMA. The previous draft is unchanged.");
  }

  useEffect(() => {
    const decision = cmaStudioApiBase(testOrigin);
    if (!decision.ok) return;
    void mobileApiClient.get<unknown>("/cma", { apiBase: decision.base }).then((res) => {
      if (!res.ok) return;
      const body = res.data as { data?: { items?: DraftListItem[] } };
      const items = body.data?.items ?? [];
      setSavedDrafts(items);
      if (!activeCmaDraftId && items[0]) void openDraft(items[0].id);
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional mount load
    if (activeCmaDraftId) void openDraft(activeCmaDraftId);
    // Resume the in-memory draft after navigation. The server list covers a restart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function findComps(override?: { id: string; updatedAt: string }) {
    const apiBase = studioBase();
    const id = override?.id ?? draftId;
    const revision = override?.updatedAt ?? updatedAt;
    if (!apiBase || !id || !revision) return;
    if (searchMode === "polygon" && ring.length < 3) {
      setMessage("Draw at least three boundary points.");
      return;
    }
    const res = await mobileApiClient.post<{ selectedComps?: Comp[]; updatedAt?: string; expansionNote?: string }>(
      `/cma/${id}/find-comps`,
      {
        expectedUpdatedAt: revision,
        radiusKm: Number(radiusKm),
        soldAgeDays: Number(soldDays),
        expand,
        soldLimit: optionalNumber(soldLimit) ?? 10,
        competitionLimit: competitionOn ? 6 : 0,
        boundary:
          searchMode === "polygon"
            ? { mode: "polygon", ring }
            : { mode: "radius" },
      },
      { apiBase },
    );
    if (!res.ok) {
      setMessage(res.message.includes("revision") ? "Report revision changed. Reopen this draft." : res.message || "Search failed.");
      return;
    }
    const body = res.data as {
      data?: {
        selectedComps?: Comp[];
        alternates?: Comp[];
        analysis?: Valuation;
        updatedAt?: string;
        expansionNote?: string;
      };
    };
    const selected = body.data?.selectedComps ?? [];
    const kept = comps.filter(
      (comp) => comp.source === "AGENT" && !selected.some((item) => item.mlsNumber === comp.mlsNumber),
    );
    const next = [...selected, ...kept];
    setComps(next);
    setPool([...next, ...(body.data?.alternates ?? [])]);
    setAnalysis(body.data?.analysis ?? null);
    if (body.data?.updatedAt) setUpdatedAt(body.data.updatedAt);
    setMessage(body.data?.expansionNote ?? "Search finished.");
  }

  async function saveEdits() {
    const apiBase = studioBase();
    if (!apiBase || !draftId || !updatedAt) return;
    const parsedPrice = parseCadAmount(price);
    if (!parsedPrice.ok) {
      setMessage(parsedPrice.message);
      return;
    }
    const res = await mobileApiClient.patch<{ updatedAt?: string }>(`/cma/${draftId}`, {
      expectedUpdatedAt: updatedAt,
      selectedComps: comps,
      recommendedListPrice: parsedPrice.amount,
      recommendationNote: note.trim() || null,
      leadId,
      recipientName: recipientName.trim() || null,
    }, { apiBase });
    if (!res.ok) {
      setMessage(res.message.includes("revision") ? "Report revision changed. Another device saved a newer draft." : res.message || "Save failed.");
      return;
    }
    const body = res.data as { data?: { updatedAt?: string; analysis?: Valuation | null }; updatedAt?: string };
    const next = body.data?.updatedAt ?? body.updatedAt;
    if (next) setUpdatedAt(next);
    if (body.data?.analysis) setAnalysis(body.data.analysis);
    setMessage("Draft saved.");
  }

  async function uploadAssets(assets: Asset[], revision: string) {
    const apiBase = studioBase();
    if (!apiBase || !draftId) return;
    let current = revision;
    const nextPhotos = [...photos];
    for (const asset of assets) {
      if (!asset.base64) {
        setMessage("The photo could not be prepared for upload.");
        return;
      }
      const res = await mobileApiClient.post<{ updatedAt?: string; photo?: DraftPhoto }>(
        `/cma/${draftId}/photos`,
        {
          jpegBase64: asset.base64,
          width: asset.width ?? 1,
          height: asset.height ?? 1,
          expectedUpdatedAt: current,
        },
        { apiBase },
      );
      if (!res.ok) {
        setMessage(res.message.includes("revision") ? "Report revision changed. Reopen this draft." : res.message || "Photo upload failed.");
        return;
      }
      const body = res.data as { data?: { updatedAt?: string; photo?: DraftPhoto } };
      if (body.data?.updatedAt) current = body.data.updatedAt;
      if (body.data?.photo) nextPhotos.push(body.data.photo);
    }
    setUpdatedAt(current);
    setPhotos(nextPhotos);
    setMessage(assets.length > 1 ? `${assets.length} photos added.` : "Photo added.");
  }

  async function addPhoto(source: "camera" | "library") {
    if (!draftId || !updatedAt) {
      setMessage("Save the draft before adding photos.");
      return;
    }
    const result = source === "camera"
      ? await launchCamera({
          mediaType: "photo",
          cameraType: "back",
          includeBase64: true,
          quality: 0.8,
          maxWidth: 1600,
          maxHeight: 1600,
          saveToPhotos: false,
        })
      : await launchImageLibrary({
          mediaType: "photo",
          selectionLimit: 12,
          includeBase64: true,
          quality: 0.8,
          maxWidth: 1600,
          maxHeight: 1600,
        });
    const blocked = pickerMessage(result);
    if (blocked) {
      setMessage(blocked);
      return;
    }
    const assets = (result.assets ?? []).filter((asset) => asset.base64);
    if (assets.length === 0) {
      setMessage("The photo could not be prepared for upload.");
      return;
    }
    await uploadAssets(assets, updatedAt);
  }

  async function updatePhotos(next: DraftPhoto[], coverId: string) {
    const apiBase = studioBase();
    if (!apiBase || !draftId || !updatedAt) return;
    const res = await mobileApiClient.patch<{ updatedAt?: string; photos?: DraftPhoto[] }>(
      `/cma/${draftId}/photos`,
      { expectedUpdatedAt: updatedAt, photoIds: next.map((photo) => photo.id), coverId },
      { apiBase },
    );
    if (!res.ok) {
      setMessage(res.message.includes("revision") ? "Report revision changed. Reopen this draft." : res.message || "Photo order could not be saved.");
      return;
    }
    const body = res.data as { data?: { updatedAt?: string; photos?: DraftPhoto[] } };
    if (body.data?.updatedAt) setUpdatedAt(body.data.updatedAt);
    setPhotos(body.data?.photos ?? next);
  }

  async function removePhoto(photoId: string) {
    const apiBase = studioBase();
    if (!apiBase || !draftId || !updatedAt) return;
    const res = await mobileApiClient.request<{ data?: { updatedAt?: string; photos?: DraftPhoto[] } }>(
      `/cma/${draftId}/photos`,
      {
        method: "DELETE",
        apiBase,
        body: JSON.stringify({ photoId, expectedUpdatedAt: updatedAt }),
      },
    );
    if (!res.ok) {
      setMessage(res.message.includes("revision") ? "Report revision changed. Reopen this draft." : res.message || "Photo could not be removed.");
      return;
    }
    const body = res.data as { data?: { updatedAt?: string; photos?: DraftPhoto[] } };
    if (body.data?.updatedAt) setUpdatedAt(body.data.updatedAt);
    setPhotos(body.data?.photos ?? photos.filter((photo) => photo.id !== photoId));
  }

  function toggleComp(mlsNumberValue: string) {
    setComps((current) => {
      if (current.some((comp) => comp.mlsNumber === mlsNumberValue)) {
        return current.filter((comp) => comp.mlsNumber !== mlsNumberValue);
      }
      const found = pool.find((comp) => comp.mlsNumber === mlsNumberValue);
      return found ? [...current, found] : current;
    });
  }

  function addAgentComparable() {
    const soldPrice = parseCadAmount(manualSold);
    if (!soldPrice.ok) {
      setMessage(soldPrice.message);
      return;
    }
    const built = buildAgentComparable({
      id: `agent-${Date.now().toString(36)}`,
      role: "SOLD",
      addressLine: manualAddress,
      city: manualCity,
      propertyType: "UNKNOWN",
      beds: null,
      baths: null,
      sqft: null,
      lat: null,
      lng: null,
      listPrice: null,
      soldPrice: soldPrice.amount,
      soldAt: null,
      note: manualNote,
    });
    if (!built.ok) {
      setMessage(built.message);
      return;
    }
    const comp = built.comp as Comp;
    setComps((current) => [...current, comp]);
    setPool((current) => [...current, comp]);
    setManualAddress("");
    setManualSold("");
    setManualNote("");
    setMessage("Agent-provided comparable added. It is not an MLS record.");
  }

  const removed = pool.filter((comp) => !comps.some((item) => item.mlsNumber === comp.mlsNumber));
  const indicated = analysis?.weightedIndicatedLow != null && analysis.weightedIndicatedHigh != null
    ? `${money(analysis.weightedIndicatedLow)} – ${money(analysis.weightedIndicatedHigh)}`
    : "Not enough sold evidence";
  const quality = analysis?.confidence ?? "Not calculated";
  const markers: CmaMapMarker[] = pool.flatMap((comp) => {
    if (comp.property.lat == null || comp.property.lng == null) return [];
    const role = comp.role === "ACTIVE" || comp.role === "CONDITIONAL" || comp.role === "SOLD" ? comp.role : "ACTIVE";
    return [{
      lat: comp.property.lat,
      lng: comp.property.lng,
      role,
      label: comp.property.addressLine,
      mlsNumber: comp.mlsNumber,
      selected: comps.some((item) => item.mlsNumber === comp.mlsNumber),
    }];
  });
  const subjectLat = Number(lat);
  const subjectLng = Number(lng);
  const workflow = creationMode === "manual" || (creationMode === "auto" && step >= 2);

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <TouchableOpacity onPress={onBack}><Text style={styles.link}>Back</Text></TouchableOpacity>
        <Text style={styles.title}>CMA Studio</Text>
      </View>
      <ScrollView horizontal contentContainerStyle={styles.steps}>
        {STAGES.map((stage) => (
          <TouchableOpacity key={stage.label} onPress={() => {
            setStep(stage.step);
            const decision = cmaStudioApiBase(testOrigin);
            if (!decision.ok || !draftId || !updatedAt) return;
            void mobileApiClient.patch(`/cma/${draftId}`, {
              expectedUpdatedAt: updatedAt,
              studioSession: {
                step: stage.step,
                searchMode,
                radiusKm: Number(radiusKm) || 1.5,
                soldAgeDays: Number(soldDays) || 90,
                expand,
                ring,
              },
            }, { apiBase: decision.base }).then((res) => {
              if (!res.ok) return;
              const body = res.data as { data?: { updatedAt?: string } };
              if (body.data?.updatedAt) setUpdatedAt(body.data.updatedAt);
            });
          }} style={[styles.step, step === stage.step && styles.stepOn]}>
            <Text style={[styles.stepText, step === stage.step && styles.stepTextOn]}>{stage.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={styles.body}>
        {creationMode == null ? (
          <View>
            <TouchableOpacity style={styles.card} onPress={startNewCma}><Text style={styles.cardTitle}>New CMA</Text></TouchableOpacity>
            <TouchableOpacity style={styles.card} onPress={() => setCreationMode("manual")}>
              <Text style={styles.cardTitle}>Manual CMA</Text>
              <Text style={styles.meta}>Walk through each stage before delivery.</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.card} onPress={() => setCreationMode("auto")}>
              <Text style={styles.cardTitle}>Auto Generate CMA</Text>
              <Text style={styles.meta}>Select an address. The draft is prepared from the listing record when one exists.</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {creationMode === "auto" && step === 0 ? (
          <View>
            <Field label="Property address" value={address} onChange={setAddress} />
            <TouchableOpacity style={styles.secondary} onPress={() => void discoverAddress()}><Text>Find property</Text></TouchableOpacity>
            {discoveryPhoto ? <Image source={{ uri: discoveryPhoto }} style={{ height: 160, width: "100%", borderRadius: 12 }} /> : null}
            {discoveryChoices.map((choice) => (
              <TouchableOpacity key={choice.mlsNumber} style={styles.card} onPress={() => void discoverAddress(choice.mlsNumber)}>
                <Text style={styles.cardTitle}>{choice.addressLine}{choice.unitNumber ? `, unit ${choice.unitNumber}` : ""}</Text>
                <Text style={styles.meta}>{choice.mlsNumber} · {choice.status}</Text>
              </TouchableOpacity>
            ))}
            {discoveryNote ? <Text style={styles.meta}>{discoveryNote}</Text> : null}
            {discoveryFields.filter((item) => item.value != null && item.value !== "").map((item) => (
              <Text key={item.label} style={styles.meta}>{item.label}: {item.value} · {item.source === "current" ? "MLS" : item.source === "historical" ? "Historical MLS" : "Not recorded"}</Text>
            ))}
            {!propertyType && discoveryNote ? (
              <View>
                <Text style={styles.meta}>Category is not in the listing record</Text>
                {PROPERTY_TYPES.map((type) => (
                  <TouchableOpacity key={type} style={[styles.card, propertyType === type && styles.cardOn]} onPress={() => setPropertyType(type)}>
                    <Text>{type}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
            <TouchableOpacity style={styles.secondary} onPress={() => setAdvancedOpen((value) => !value)}>
              <Text>{advancedOpen ? "Hide advanced search settings" : "Advanced search settings"}</Text>
            </TouchableOpacity>
            {advancedOpen ? (
              <View>
                <Field label="Search radius km" value={radiusKm} onChange={setRadiusKm} />
                <Field label="Sold within days" value={soldDays} onChange={setSoldDays} />
                <Field label="Comparable count" value={soldLimit} onChange={setSoldLimit} />
                <TouchableOpacity style={styles.secondary} onPress={() => setExpand((value) => !value)}><Text>{expand ? "Search expansion on" : "Search expansion off"}</Text></TouchableOpacity>
                <TouchableOpacity style={styles.secondary} onPress={() => setCompetitionOn((value) => !value)}><Text>{competitionOn ? "Include active and conditional" : "Sold evidence only"}</Text></TouchableOpacity>
              </View>
            ) : null}
            <TouchableOpacity style={styles.primary} onPress={() => void generateCma()}><Text style={styles.primaryText}>Generate CMA</Text></TouchableOpacity>
            {draftId && !discoveryPhoto ? (
              <View>
                <Text style={styles.meta}>No MLS photograph is on file. Add one from this device.</Text>
                <TouchableOpacity style={styles.secondary} onPress={() => void addPhoto("camera")}><Text>Camera</Text></TouchableOpacity>
                <TouchableOpacity style={styles.secondary} onPress={() => void addPhoto("library")}><Text>Gallery</Text></TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}
        {creationMode === "manual" && step === 0 ? (
          <View>
            <TouchableOpacity style={styles.card} onPress={startNewCma}><Text style={styles.cardTitle}>New CMA</Text></TouchableOpacity>
            {savedDrafts.slice(0, 8).map((draft) => (
              <TouchableOpacity key={draft.id} style={styles.card} onPress={() => void openDraft(draft.id)}>
                <Text style={styles.cardTitle}>{draft.subjectAddress || "Untitled draft"}</Text>
                <Text style={styles.meta}>{draft.city}</Text>
              </TouchableOpacity>
            ))}
            {(["MLS", "HISTORICAL", "MANUAL"] as const).map((value) => (
              <TouchableOpacity key={value} style={[styles.card, origin === value && styles.cardOn]} onPress={() => setOrigin(value)}>
                <Text style={styles.cardTitle}>{value === "MANUAL" ? "Add manually" : value === "MLS" ? "Search MLS" : "Historical listing"}</Text>
                <Text style={styles.meta}>{value === "MANUAL" ? "Never written into the MLS inventory" : "Uses the listing record"}</Text>
              </TouchableOpacity>
            ))}
            {isStagingMode() ? (
              <Text style={styles.meta}>Staging · {testOrigin}</Text>
            ) : isDevFlavor() ? (
              <Field label="Isolated test server" value={testOrigin} onChange={setTestOrigin} />
            ) : (
              <Text style={styles.meta}>CMA Studio uses the HouzzatPRO production API.</Text>
            )}
            <Text style={styles.meta}>{isStagingMode() ? "Every request in this build uses staging." : isDevFlavor() ? "This development build does not call the production API." : "Requests use the production API."}</Text>
            <TouchableOpacity style={styles.primary} onPress={() => setStep(1)}><Text style={styles.primaryText}>Continue</Text></TouchableOpacity>
          </View>
        ) : null}
        {creationMode === "manual" && step === 1 ? (
          <View>
            {origin !== "MANUAL" ? <Field label="MLS number" value={mlsNumber} onChange={setMlsNumber} /> : null}
            <Field label="Address" value={address} onChange={setAddress} />
            <Field label="City" value={city} onChange={setCity} />
            <Text style={styles.meta}>Category</Text>
            {PROPERTY_TYPES.map((type) => (
              <TouchableOpacity key={type} style={[styles.card, propertyType === type && styles.cardOn]} onPress={() => setPropertyType(type)}>
                <Text>{type}</Text>
              </TouchableOpacity>
            ))}
            <Field label="Bedrooms (blank if unknown)" value={beds} onChange={setBeds} />
            <Field label="Bathrooms (blank if unknown)" value={baths} onChange={setBaths} />
            <Field label="Living area sqft" value={sqft} onChange={setSqft} />
            <Field label="Lot dimensions" value={lotSize} onChange={setLotSize} />
            <Field label="Garage" value={garage} onChange={setGarage} />
            <Field label="Parking spaces" value={parking} onChange={setParking} />
            <Field label="Year built" value={yearBuilt} onChange={setYearBuilt} />
            <Field label="Features" value={features} onChange={setFeatures} />
            <Field label="Condition" value={conditionNote} onChange={setConditionNote} />
            <Field label="Agent notes" value={agentNotes} onChange={setAgentNotes} />
            <Text style={styles.meta}>Location comes from the MLS match or the address directory. Coordinates are not typed in.</Text>
            <TouchableOpacity style={styles.primary} onPress={() => void saveDraft()}><Text style={styles.primaryText}>Save draft</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => void addPhoto("camera")}><Text>Camera</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => void addPhoto("library")}><Text>Gallery</Text></TouchableOpacity>
            {photos.map((photo, index) => (
              <View key={photo.id} style={styles.card}>
                <Text>{photo.cover ? "Cover photo" : `Photo ${index + 1}`}</Text>
                <View style={styles.row}>
                  <TouchableOpacity onPress={() => {
                    if (index === 0) return;
                    const next = [...photos];
                    const prior = next[index - 1];
                    const current = next[index];
                    if (!prior || !current) return;
                    next[index - 1] = current;
                    next[index] = prior;
                    const cover = next.find((item) => item.cover) ?? next[0];
                    if (cover) void updatePhotos(next, cover.id);
                  }}><Text style={styles.link}>Earlier</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => void updatePhotos(photos, photo.id)}><Text style={styles.link}>Cover</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => void removePhoto(photo.id)}><Text style={styles.link}>Remove</Text></TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        ) : null}
        {workflow && step === 2 ? (
          <View>
            <Field label="Search radius km" value={radiusKm} onChange={setRadiusKm} />
            <Field label="Sold within days" value={soldDays} onChange={setSoldDays} />
            <Field label="Comparable count" value={soldLimit} onChange={setSoldLimit} />
            <TouchableOpacity style={styles.secondary} onPress={() => setExpand((value) => !value)}><Text>{expand ? "Search expansion on" : "Search expansion off"}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => setCompetitionOn((value) => !value)}><Text>{competitionOn ? "Include active and conditional" : "Sold evidence only"}</Text></TouchableOpacity>
            <View style={styles.row}>
              <TouchableOpacity style={[styles.secondary, searchMode === "radius" && styles.cardOn]} onPress={() => setSearchMode("radius")}><Text>Radius</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.secondary, searchMode === "polygon" && styles.cardOn]} onPress={() => setSearchMode("polygon")}><Text>Boundary</Text></TouchableOpacity>
              {searchMode === "polygon" ? (
                <TouchableOpacity style={styles.secondary} onPress={() => setRing([])}><Text>Clear</Text></TouchableOpacity>
              ) : null}
            </View>
            {Number.isFinite(subjectLat) && Number.isFinite(subjectLng) ? (
              <CmaStudioMap
                lat={subjectLat}
                lng={subjectLng}
                mode={searchMode}
                ring={ring}
                markers={markers}
                onRingChange={setRing}
                onToggle={toggleComp}
              />
            ) : (
              <Text style={styles.meta}>The map opens after the address location is resolved. Latitude and longitude are not typed in.</Text>
            )}
            <Text style={styles.meta}>
              {searchMode === "polygon"
                ? "Tap the map to add points. Drag a point to move it. Sold, active, and conditional markers use separate colors."
                : "Tap a marker to include or exclude that comparable. Search uses the radius and sold window above."}
            </Text>
            <TouchableOpacity style={styles.primary} onPress={() => void findComps()}><Text style={styles.primaryText}>Find comparables</Text></TouchableOpacity>
            {pool.map((comp) => {
              const included = comps.some((item) => item.mlsNumber === comp.mlsNumber);
              return (
                <TouchableOpacity key={comp.mlsNumber} style={styles.card} onPress={() => toggleComp(comp.mlsNumber)}>
                  <Text>{comp.property.addressLine}</Text>
                  <Text style={styles.meta}>
                    {comp.source === "AGENT" ? "Agent-provided. Not an MLS record. " : ""}
                    {comp.role === "SOLD"
                      ? comp.property.soldPrice
                        ? `Sold $${comp.property.soldPrice.toLocaleString()}`
                        : "Sold price unavailable"
                      : `Asking $${comp.property.listPrice.toLocaleString()}`}
                    {` · ${recordedCount(comp.property.beds, "bd")}`}
                    {comp.property.baths == null ? "" : ` · ${recordedCount(comp.property.baths, "ba")}`}
                    {` · ${recordedArea(comp.property.sqft)}`}
                    {included ? " · tap to remove" : " · tap to add"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
        {workflow && step === 3 ? (
          <View>
            {comps.filter((comp) => comp.role === "SOLD").map((comp) => (
              <View key={comp.mlsNumber} style={styles.card}>
                <Text>{comp.property.addressLine}</Text>
                <Field
                  label="Adjustment dollars"
                  value={comp.adjustmentAmount == null ? "" : String(comp.adjustmentAmount)}
                  onChange={(value) => {
                    setComps((current) => current.map((item) =>
                      item.mlsNumber === comp.mlsNumber
                        ? { ...item, adjustmentAmount: value.trim() === "" ? undefined : Number(value) }
                        : item,
                    ));
                  }}
                />
                <Field
                  label="Reason"
                  value={comp.adjustmentReason ?? ""}
                  onChange={(value) => {
                    setComps((current) => current.map((item) =>
                      item.mlsNumber === comp.mlsNumber ? { ...item, adjustmentReason: value } : item,
                    ));
                  }}
                />
              </View>
            ))}
            {removed.map((comp) => (
              <TouchableOpacity key={comp.mlsNumber} style={styles.card} onPress={() => toggleComp(comp.mlsNumber)}>
                <Text>Restore {comp.property.addressLine}</Text>
                {comp.source === "AGENT" ? <Text style={styles.meta}>Agent-provided. Not an MLS record.</Text> : null}
              </TouchableOpacity>
            ))}
            <Field label="Agent-provided address" value={manualAddress} onChange={setManualAddress} />
            <Field label="City" value={manualCity} onChange={setManualCity} />
            <Field label="Recorded sold price" value={manualSold} onChange={setManualSold} />
            <Field label="Where this information came from" value={manualNote} onChange={setManualNote} />
            <TouchableOpacity style={styles.secondary} onPress={addAgentComparable}><Text>Add agent-provided comparable</Text></TouchableOpacity>
            <TouchableOpacity style={styles.primary} onPress={() => { void (async () => { await saveEdits(); setStep(4); })(); }}><Text style={styles.primaryText}>Save and price</Text></TouchableOpacity>
          </View>
        ) : null}
        {workflow && step === 4 ? (
          <View>
            <Text style={styles.cardTitle}>Evidence {quality}</Text>
            <Text style={styles.meta}>Actual sold median {money(analysis?.actualMedianSoldPrice ?? analysis?.medianSoldPrice)}</Text>
            <Text style={styles.meta}>Actual sold range {money(analysis?.observedSoldLow)} – {money(analysis?.observedSoldHigh)}</Text>
            <Text style={styles.meta}>Adjusted median {money(analysis?.adjustedMedianPrice)}</Text>
            <Text style={styles.meta}>Adjusted range {money(analysis?.adjustedObservedLow)} – {money(analysis?.adjustedObservedHigh)}</Text>
            <Text style={styles.meta}>System-supported indicated range {indicated}</Text>
            <Field label="Agent-recommended listing price" value={price} onChange={setPrice} />
            <Field label="Reasoning" value={note} onChange={setNote} />
            <TouchableOpacity style={styles.primary} onPress={() => { void (async () => { await saveEdits(); setStep(5); })(); }}><Text style={styles.primaryText}>Save and preview</Text></TouchableOpacity>
          </View>
        ) : null}
        {workflow && step === 5 ? (
          <View style={styles.preview}>
            <Text style={styles.previewTitle}>{address || "Subject property"}</Text>
            <Text style={styles.meta}>{quality}</Text>
            <Text style={styles.previewText}>System-supported indicated range {indicated}</Text>
            <Text style={styles.previewText}>Agent recommendation: {priceLabel(price)}</Text>
            <TouchableOpacity style={styles.primary} onPress={() => setStep(6)}><Text style={styles.primaryText}>Continue to delivery</Text></TouchableOpacity>
          </View>
        ) : null}
        {workflow && step === 6 ? (
          <View>
            <Text style={styles.meta}>{token ? "Download the PDF yourself, or invite a lead. The link does not open sold data until that client signs in." : "Save a draft before delivery."}</Text>
            <Field label="Recipient name (optional)" value={recipientName} onChange={setRecipientName} />
            <Field label="Existing lead ID (optional)" value={leadId ?? ""} onChange={(value) => setLeadId(value.trim() || null)} />
            <Text style={styles.cardTitle}>New prospective lead</Text>
            <Field label="Name" value={newLeadName} onChange={setNewLeadName} />
            <Field label="Email" value={newLeadEmail} onChange={setNewLeadEmail} />
            <Field label="Phone" value={newLeadPhone} onChange={setNewLeadPhone} />
            <TouchableOpacity style={styles.secondary} onPress={() => setNewLeadAttested((value) => !value)}>
              <Text>{newLeadAttested ? "Permission confirmed" : "Confirm permission to contact this lead"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => void createProspect()}><Text>Create prospective lead</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => void downloadStudioPdf()}><Text>Download PDF</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => void printStudioPdf()}><Text>Print PDF</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => void shareStudioPdf()}><Text>Share PDF file</Text></TouchableOpacity>
            <TouchableOpacity style={styles.primary} disabled={!leadId} onPress={() => void sendInvitation("email")}><Text style={styles.primaryText}>Email invitation</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} disabled={!leadId} onPress={() => void sendInvitation("sms")}><Text>SMS invitation</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} disabled={!leadId} onPress={() => void sendInvitation("whatsapp")}><Text>WhatsApp invitation</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} disabled={!leadId} onPress={() => void sendInvitation("chat")}><Text>CRM chat invitation</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} disabled={!leadId} onPress={() => void sendInvitation("link")}><Text>Copy secure link</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} disabled={!leadId} onPress={() => void sendInvitation("link", true)}><Text>Renew access</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} disabled={!leadId} onPress={() => void revokeInvitation()}><Text>Revoke invitation</Text></TouchableOpacity>
          </View>
        ) : null}
        {message ? <Text style={styles.meta}>{message}</Text> : null}
      </ScrollView>
    </View>
  );

  async function createProspect() {
    const apiBase = studioBase();
    if (!apiBase) return;
    if (!newLeadAttested) {
      setMessage("Confirm permission to contact this lead before creating it.");
      return;
    }
    const res = await mobileApiClient.post<{ leadId?: string; matches?: Array<{ leadId?: string }>; message?: string }>(
      "/leads",
      {
        name: newLeadName.trim(),
        email: newLeadEmail.trim() || undefined,
        phone: newLeadPhone.trim() || undefined,
        sendWelcomeEmail: false,
        profiles: { buyer: true, seller: false },
        attestation: { confirmed: true, statement: LEAD_ATTESTATION },
      },
      { apiBase },
    );
    if (!res.ok) {
      const details = res.details as { matches?: Array<{ leadId?: string }> } | undefined;
      const existing = details?.matches?.find((match) => match.leadId)?.leadId;
      if (existing) {
        setLeadId(existing);
        setMessage("That contact already exists. The existing lead was selected.");
        return;
      }
      setMessage(res.message || "The lead was not created.");
      return;
    }
    const body = res.data as { data?: { leadId?: string }; leadId?: string };
    const created = body.data?.leadId ?? body.leadId;
    if (!created) {
      setMessage("The lead was not created.");
      return;
    }
    setLeadId(created);
    setNewLeadAttested(false);
    setMessage("Prospective lead created. No welcome email was sent.");
  }

  async function studioPdf() {
    const apiBase = studioBase();
    if (!apiBase || !draftId) return null;
    const res = await mobileApiClient.getPdf(`/cma/${draftId}/pdf`, { apiBase, timeoutMs: 90000 });
    if (!res.ok) {
      setMessage(res.message || "Couldn't generate PDF");
      return null;
    }
    return {
      base64: arrayBufferToBase64(res.bytes),
      filename: res.filename || "CMA.pdf",
    };
  }

  async function downloadStudioPdf() {
    const pdf = await studioPdf();
    if (!pdf) return;
    const saved = await saveCmaPdfToDevice(pdf.filename, pdf.base64);
    setMessage(saved.ok ? "PDF saved on this device." : saved.message);
  }

  async function printStudioPdf() {
    const pdf = await studioPdf();
    if (!pdf) return;
    const printed = await printCmaPdf(pdf.filename, pdf.base64);
    setMessage(printed.ok ? "Print sheet opened." : printed.message);
  }

  async function shareStudioPdf() {
    const pdf = await studioPdf();
    if (!pdf) return;
    const shared = await shareCmaPdf(pdf.filename, pdf.base64);
    setMessage(shared.ok ? "PDF ready to share." : shared.message);
  }

  async function sendInvitation(channel: "email" | "sms" | "whatsapp" | "chat" | "link", renew = false) {
    const apiBase = studioBase();
    if (!apiBase || !draftId) return;
    if (!leadId) {
      setMessage("Attach a lead before sending a client invitation. Download the PDF for a standalone report.");
      return;
    }
    await saveEdits();
    const res = await mobileApiClient.post<{ message?: string; url?: string; whatsAppHref?: string | null }>(
      `/cma/${draftId}/invitation`,
      renew ? { channel: "link", renew: true } : { channel },
      { apiBase },
    );
    if (!res.ok) {
      setMessage(res.message || "The invitation was not sent.");
      return;
    }
    const body = res.data as { data?: { message?: string; url?: string; whatsAppHref?: string | null } };
    const data = body.data;
    if (channel === "whatsapp" && data?.whatsAppHref) {
      void Linking.openURL(data.whatsAppHref);
    }
    if (channel === "link" && data?.url && !renew) {
      await Share.share({ message: data.url });
    }
    setMessage(data?.message || "Invitation ready.");
  }

  async function revokeInvitation() {
    const apiBase = studioBase();
    if (!apiBase || !draftId || !updatedAt) return;
    const res = await mobileApiClient.patch(`/cma/${draftId}`, {
      expectedUpdatedAt: updatedAt,
      revoke: true,
    }, { apiBase });
    if (!res.ok) {
      setMessage(res.message || "The invitation was not revoked.");
      return;
    }
    const body = res.data as { data?: { updatedAt?: string } };
    if (body.data?.updatedAt) setUpdatedAt(body.data.updatedAt);
    setMessage("Invitation revoked. This report remains available to you.");
  }
}

function pickerMessage(result: ImagePickerResponse): string | null {
  if (result.didCancel) return "Photo selection was cancelled.";
  if (!result.errorCode) return null;
  switch (result.errorCode) {
    case "camera_unavailable":
      return "This device does not have a camera.";
    case "permission":
      return "Camera or photo library permission was denied.";
    case "others":
      return result.errorMessage ?? "The photo could not be opened.";
    default: {
      const unexpected: never = result.errorCode;
      return unexpected;
    }
  }
}

function optionalNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}

function priceLabel(value: string): string {
  if (!value.trim()) return "Not set";
  const parsed = parseCadAmount(value);
  if (!parsed.ok || parsed.amount == null) return "Enter a valid price";
  return formatCad(parsed.amount);
}

function money(value: number | null | undefined): string {
  return formatCad(value);
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={styles.field}>
      <Text style={styles.meta}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f4f1ea" },
  top: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  title: { fontSize: 20, color: "#1c1917" },
  link: { color: "#0f766e" },
  steps: { paddingHorizontal: 12, gap: 8 },
  step: { backgroundColor: "#fff", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  stepOn: { backgroundColor: "#1c1917" },
  stepText: { color: "#1c1917", fontSize: 12 },
  stepTextOn: { color: "#fff" },
  body: { padding: 16, gap: 10 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 12, marginBottom: 8 },
  cardOn: { borderWidth: 1, borderColor: "#0f766e" },
  cardTitle: { fontSize: 16, color: "#1c1917" },
  meta: { color: "#57534e", marginTop: 4 },
  row: { flexDirection: "row", gap: 12, marginTop: 8, alignItems: "center" },
  primary: { backgroundColor: "#0f766e", borderRadius: 10, padding: 12, marginTop: 8 },
  primaryText: { color: "#fff", textAlign: "center" },
  secondary: { backgroundColor: "#fff", borderRadius: 10, padding: 12, marginTop: 8 },
  field: { marginTop: 8 },
  input: { backgroundColor: "#fff", borderRadius: 8, padding: 10, marginTop: 4 },
  preview: { backgroundColor: "#1c1917", borderRadius: 16, padding: 16 },
  previewTitle: { color: "#fff", fontSize: 24 },
  previewText: { color: "#fff", marginTop: 8 },
});
