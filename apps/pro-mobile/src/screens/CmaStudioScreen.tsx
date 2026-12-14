/**
 * Native CMA Studio. Uses the same draft, search, adjustment, and photo
 * contracts as the web studio. Manual subjects are not written to MLS.
 * CMA calls go to an isolated test server, not the production API.
 */

import React, { useEffect, useState } from "react";
import {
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
import { CmaStudioMap, type CmaMapMarker } from "../components/CmaStudioMap";
import { cmaStudioApiBase, defaultCmaStudioOrigin } from "../lib/cma-studio-api";
import { isStagingMode } from "../lib/variant-flags";
import { cmaNativeShare, cmaWhatsAppHref } from "../../../../src/lib/cma/studio-share";

const STEPS = ["Subject", "Details", "Comparables", "Adjust", "Pricing", "Preview", "Deliver"] as const;

type Origin = "MLS" | "HISTORICAL" | "MANUAL";
type SearchMode = "radius" | "polygon";

type Comp = {
  mlsNumber: string;
  role: "SOLD" | "ACTIVE" | "CONDITIONAL" | string;
  distanceKm: number;
  adjustmentAmount?: number;
  adjustmentReason?: string;
  property: {
    addressLine: string;
    soldPrice: number | null;
    listPrice: number;
    beds: number;
    lat?: number;
    lng?: number;
  };
};

type DraftPhoto = { id: string; cover: boolean };
type DraftListItem = { id: string; subjectAddress: string | null; city: string; updatedAt: string };

let activeCmaDraftId: string | null = null;

export function CmaStudioScreen({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [origin, setOrigin] = useState<Origin>("MANUAL");
  const [searchMode, setSearchMode] = useState<SearchMode>("radius");
  const [ring, setRing] = useState<Array<{ lat: number; lng: number }>>([]);
  const [mlsNumber, setMlsNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [testOrigin, setTestOrigin] = useState(defaultCmaStudioOrigin(Platform.OS));
  const [draftId, setDraftId] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [comps, setComps] = useState<Comp[]>([]);
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [attachPdf, setAttachPdf] = useState(false);
  const [pdfFallback, setPdfFallback] = useState(false);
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

  async function saveDraft() {
    const apiBase = studioBase();
    if (!apiBase) return;
    const latitude = Number(lat);
    const longitude = Number(lng);
    const res = await mobileApiClient.post<{ id?: string; token?: string; updatedAt?: string; shareUrl?: string }>(
      "/cma/draft",
      {
        subject: {
          origin,
          mlsNumber: origin === "MANUAL" ? null : mlsNumber.trim(),
          addressLine: address.trim(),
          city: city.trim(),
          propertyType: "DETACHED",
          beds: null,
          baths: null,
          lat: latitude,
          lng: longitude,
        },
      },
      { apiBase },
    );
    if (!res.ok) {
      setMessage(res.message || "The draft could not be saved.");
      return;
    }
    const body = res.data as {
      data?: { id?: string; token?: string; updatedAt?: string; shareUrl?: string };
    };
    const saved = body.data;
    if (!saved?.id || !saved.updatedAt) {
      setMessage("The draft could not be saved.");
      return;
    }
    setDraftId(saved.id);
    setUpdatedAt(saved.updatedAt);
    setToken(saved.token ?? null);
    setShareUrl(saved.shareUrl ?? null);
    activeCmaDraftId = saved.id;
    setStep(2);
    setMessage("Draft saved. A manual property stays on this report.");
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
        shareUrl: string;
        updatedAt: string;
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
    setShareUrl(draft.shareUrl);
    setAddress(draft.subjectSnapshot.addressLine);
    setCity(draft.subjectSnapshot.city);
    setLat(String(draft.subjectSnapshot.lat));
    setLng(String(draft.subjectSnapshot.lng));
    setMlsNumber(draft.subjectSnapshot.mlsNumber ?? "");
    setOrigin(draft.subjectSnapshot.origin ?? "MANUAL");
    setPhotos(draft.subjectSnapshot.photos ?? []);
    setComps(draft.selectedComps?.items ?? []);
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
    setShareUrl(null);
    setStep(0);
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

  async function findComps() {
    const apiBase = studioBase();
    if (!apiBase || !draftId || !updatedAt) return;
    if (searchMode === "polygon" && ring.length < 3) {
      setMessage("Draw at least three boundary points.");
      return;
    }
    const res = await mobileApiClient.post<{ selectedComps?: Comp[]; updatedAt?: string; expansionNote?: string }>(
      `/cma/${draftId}/find-comps`,
      {
        expectedUpdatedAt: updatedAt,
        radiusKm: 1.5,
        soldAgeDays: 90,
        expand: searchMode === "radius",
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
    const body = res.data as { data?: { selectedComps?: Comp[]; updatedAt?: string; expansionNote?: string } };
    setComps(body.data?.selectedComps ?? []);
    if (body.data?.updatedAt) setUpdatedAt(body.data.updatedAt);
    setMessage(body.data?.expansionNote ?? "Search finished.");
  }

  async function saveEdits() {
    const apiBase = studioBase();
    if (!apiBase || !draftId || !updatedAt) return;
    const res = await mobileApiClient.patch<{ updatedAt?: string }>(`/cma/${draftId}`, {
      expectedUpdatedAt: updatedAt,
      selectedComps: comps,
      recommendedListPrice: price.trim() === "" ? null : Number(price),
      recommendationNote: note.trim() || null,
    }, { apiBase });
    if (!res.ok) {
      setMessage(res.message.includes("revision") ? "Report revision changed. Another device saved a newer draft." : res.message || "Save failed.");
      return;
    }
    const body = res.data as { data?: { updatedAt?: string }; updatedAt?: string };
    const next = body.data?.updatedAt ?? body.updatedAt;
    if (next) setUpdatedAt(next);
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
    setComps((current) =>
      current.some((comp) => comp.mlsNumber === mlsNumberValue)
        ? current.filter((comp) => comp.mlsNumber !== mlsNumberValue)
        : current,
    );
  }

  const sold = comps.filter((comp) => comp.role === "SOLD" && (comp.property.soldPrice ?? 0) > 0);
  const quality = evidenceLabel(sold.length);
  const markers: CmaMapMarker[] = comps.flatMap((comp) => {
    if (comp.property.lat == null || comp.property.lng == null) return [];
    const role = comp.role === "ACTIVE" || comp.role === "CONDITIONAL" || comp.role === "SOLD" ? comp.role : "ACTIVE";
    return [{
      lat: comp.property.lat,
      lng: comp.property.lng,
      role,
      label: comp.property.addressLine,
      mlsNumber: comp.mlsNumber,
      selected: true,
    }];
  });
  const subjectLat = Number(lat);
  const subjectLng = Number(lng);

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <TouchableOpacity onPress={onBack}><Text style={styles.link}>Back</Text></TouchableOpacity>
        <Text style={styles.title}>CMA Studio</Text>
      </View>
      <ScrollView horizontal contentContainerStyle={styles.steps}>
        {STEPS.map((label, index) => (
          <TouchableOpacity key={label} onPress={() => {
            setStep(index);
            const decision = cmaStudioApiBase(testOrigin);
            if (!decision.ok || !draftId || !updatedAt) return;
            void mobileApiClient.patch(`/cma/${draftId}`, {
              expectedUpdatedAt: updatedAt,
              studioSession: {
                step: index,
                searchMode,
                radiusKm: 1.5,
                soldAgeDays: 90,
                expand: searchMode === "radius",
                ring,
              },
            }, { apiBase: decision.base }).then((res) => {
              if (!res.ok) return;
              const body = res.data as { data?: { updatedAt?: string } };
              if (body.data?.updatedAt) setUpdatedAt(body.data.updatedAt);
            });
          }} style={[styles.step, step === index && styles.stepOn]}>
            <Text style={[styles.stepText, step === index && styles.stepTextOn]}>{index + 1} {label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={styles.body}>
        {step === 0 ? (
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
            ) : (
              <Field label="Isolated test server" value={testOrigin} onChange={setTestOrigin} />
            )}
            <Text style={styles.meta}>{isStagingMode() ? "Every request in this build uses staging." : "CMA Studio does not call the production API."}</Text>
            <TouchableOpacity style={styles.primary} onPress={() => setStep(1)}><Text style={styles.primaryText}>Continue</Text></TouchableOpacity>
          </View>
        ) : null}
        {step === 1 ? (
          <View>
            {origin !== "MANUAL" ? <Field label="MLS number" value={mlsNumber} onChange={setMlsNumber} /> : null}
            <Field label="Address" value={address} onChange={setAddress} />
            <Field label="City" value={city} onChange={setCity} />
            <Field label="Latitude" value={lat} onChange={setLat} />
            <Field label="Longitude" value={lng} onChange={setLng} />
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
        {step === 2 ? (
          <View>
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
              <Text style={styles.meta}>Enter the subject latitude and longitude to open the map.</Text>
            )}
            <Text style={styles.meta}>
              {searchMode === "polygon"
                ? "Tap the map to add points. Drag a point to move it. Sold, active, and conditional markers use separate colors."
                : "Radius search keeps the sold, active, and conditional markers. Tap a marker to remove that comparable."}
            </Text>
            <TouchableOpacity style={styles.primary} onPress={() => void findComps()}><Text style={styles.primaryText}>Find comparables</Text></TouchableOpacity>
            {comps.map((comp) => (
              <TouchableOpacity key={comp.mlsNumber} style={styles.card} onPress={() => toggleComp(comp.mlsNumber)}>
                <Text>{comp.property.addressLine}</Text>
                <Text style={styles.meta}>
                  {comp.role === "SOLD"
                    ? comp.property.soldPrice
                      ? `Sold $${comp.property.soldPrice.toLocaleString()}`
                      : "Sold price unavailable"
                    : `Asking $${comp.property.listPrice.toLocaleString()}`}
                  {" · tap to remove"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {step === 3 ? (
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
            <TouchableOpacity style={styles.primary} onPress={() => { void saveEdits(); setStep(4); }}><Text style={styles.primaryText}>Save and price</Text></TouchableOpacity>
          </View>
        ) : null}
        {step === 4 ? (
          <View>
            <Text style={styles.cardTitle}>{quality}</Text>
            <Field label="Recommended list price" value={price} onChange={setPrice} />
            <Field label="Reasoning" value={note} onChange={setNote} />
            <TouchableOpacity style={styles.primary} onPress={() => { void saveEdits(); setStep(5); }}><Text style={styles.primaryText}>Save and preview</Text></TouchableOpacity>
          </View>
        ) : null}
        {step === 5 ? (
          <View style={styles.preview}>
            <Text style={styles.previewTitle}>{address || "Subject property"}</Text>
            <Text style={styles.meta}>{quality}</Text>
            <Text style={styles.previewText}>Agent recommendation: {price.trim() ? `$${Number(price).toLocaleString()}` : "Not set"}</Text>
            <TouchableOpacity style={styles.primary} onPress={() => setStep(6)}><Text style={styles.primaryText}>Continue to delivery</Text></TouchableOpacity>
          </View>
        ) : null}
        {step === 6 ? (
          <View>
            <Text style={styles.meta}>{token ? "A share link is ready on the test server." : "Save a draft to create the share link."}</Text>
            <TouchableOpacity style={styles.secondary} onPress={() => {
              if (!shareUrl) return;
              const payload = cmaNativeShare({ address, url: shareUrl });
              void Share.share({ title: payload.title, message: payload.text, url: payload.url });
            }}><Text>Share link</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => {
              if (!shareUrl) return;
              void Linking.openURL(cmaWhatsAppHref({ url: shareUrl, address }));
            }}><Text>WhatsApp</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => setAttachPdf((value) => !value)}>
              <Text>{attachPdf ? "PDF attachment on" : "PDF attachment off"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondary} disabled={!attachPdf} onPress={() => setPdfFallback((value) => !value)}>
              <Text>{pdfFallback ? "Link fallback selected" : "If the PDF fails, ask before sending the link"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.primary} onPress={() => void emailDraft()}><Text style={styles.primaryText}>Email the linked client</Text></TouchableOpacity>
          </View>
        ) : null}
        {message ? <Text style={styles.meta}>{message}</Text> : null}
      </ScrollView>
    </View>
  );

  async function emailDraft() {
    const apiBase = studioBase();
    if (!apiBase || !draftId) return;
    const res = await mobileApiClient.post<{ attachment?: string; message?: string | null }>(
      `/cma/${draftId}/email`,
      { attachPdf, pdfFallback: pdfFallback ? "link" : "none" },
      { apiBase },
    );
    if (!res.ok) {
      setMessage(res.message || "The email was not sent.");
      return;
    }
    const body = res.data as { data?: { attachment?: string; message?: string | null } };
    setMessage(body.data?.message || (body.data?.attachment === "pdf" ? "Email sent with the PDF attached." : "Email sent with the link only."));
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

function evidenceLabel(soldCount: number): string {
  if (soldCount === 0) return "There are not enough sold comparables to calculate a valuation.";
  if (soldCount >= 6) return `Evidence quality is high from ${soldCount} sold comparables.`;
  if (soldCount >= 3) return `Evidence quality is good from ${soldCount} sold comparables.`;
  return `Evidence quality is limited from ${soldCount} sold comparable${soldCount === 1 ? "" : "s"}.`;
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
