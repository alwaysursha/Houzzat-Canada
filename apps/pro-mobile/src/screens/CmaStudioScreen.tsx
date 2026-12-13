/**
 * Native CMA Studio. Uses the same draft, search, adjustment, and photo
 * contracts as the web studio. Manual subjects are not written to MLS.
 */

import React, { useState } from "react";
import {
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { mobileApiClient } from "../api/client";
import { cmaNativeShare, cmaWhatsAppHref } from "../../../../src/lib/cma/studio-share";

const STEPS = ["Subject", "Details", "Comparables", "Adjust", "Pricing", "Preview", "Deliver"] as const;

type Origin = "MLS" | "HISTORICAL" | "MANUAL";

type Comp = {
  mlsNumber: string;
  role: string;
  distanceKm: number;
  adjustmentAmount?: number;
  adjustmentReason?: string;
  property: {
    addressLine: string;
    soldPrice: number | null;
    listPrice: number;
    beds: number;
  };
};

export function CmaStudioScreen({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [origin, setOrigin] = useState<Origin>("MANUAL");
  const [mlsNumber, setMlsNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [comps, setComps] = useState<Comp[]>([]);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  async function saveDraft() {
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
    setStep(2);
    setMessage("Draft saved. A manual property stays on this report.");
  }

  async function findComps() {
    if (!draftId || !updatedAt) return;
    const res = await mobileApiClient.post<{ selectedComps?: Comp[]; updatedAt?: string; expansionNote?: string }>(
      `/cma/${draftId}/find-comps`,
      { expectedUpdatedAt: updatedAt, radiusKm: 1.5, soldAgeDays: 90, expand: true, boundary: { mode: "radius" } },
    );
    if (!res.ok) {
      setMessage(res.status === 409 ? "Report revision changed. Reopen this draft." : res.message || "Search failed.");
      return;
    }
    const body = res.data as { data?: { selectedComps?: Comp[]; updatedAt?: string; expansionNote?: string } };
    setComps(body.data?.selectedComps ?? []);
    if (body.data?.updatedAt) setUpdatedAt(body.data.updatedAt);
    setMessage(body.data?.expansionNote ?? "Search finished.");
  }

  async function saveEdits() {
    if (!draftId || !updatedAt) return;
    const res = await mobileApiClient.patch<{ updatedAt?: string }>(`/cma/${draftId}`, {
      expectedUpdatedAt: updatedAt,
      selectedComps: comps,
      recommendedListPrice: price.trim() === "" ? null : Number(price),
      recommendationNote: note.trim() || null,
    });
    if (!res.ok) {
      setMessage(res.status === 409 ? "Report revision changed. Another device saved a newer draft." : res.message || "Save failed.");
      return;
    }
    const body = res.data as { data?: { updatedAt?: string }; updatedAt?: string };
    const next = body.data?.updatedAt ?? body.updatedAt;
    if (next) setUpdatedAt(next);
    setMessage("Draft saved.");
  }

  async function addPhoto(source: "camera" | "library") {
    if (!draftId || !updatedAt) {
      setMessage("Save the draft before adding photos.");
      return;
    }
    setMessage(
      source === "camera"
        ? "Camera capture needs the native image picker in this development build. Photos still upload through the saved report once a JPEG is available."
        : "Gallery selection needs the native image picker in this development build. Photos still upload through the saved report once a JPEG is available.",
    );
  }

  const sold = comps.filter((comp) => comp.role === "SOLD" && (comp.property.soldPrice ?? 0) > 0);

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <TouchableOpacity onPress={onBack}><Text style={styles.link}>Back</Text></TouchableOpacity>
        <Text style={styles.title}>CMA Studio</Text>
      </View>
      <ScrollView horizontal contentContainerStyle={styles.steps}>
        {STEPS.map((label, index) => (
          <TouchableOpacity key={label} onPress={() => setStep(index)} style={[styles.step, step === index && styles.stepOn]}>
            <Text style={[styles.stepText, step === index && styles.stepTextOn]}>{index + 1} {label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={styles.body}>
        {step === 0 ? (
          <View>
            {(["MLS", "HISTORICAL", "MANUAL"] as const).map((value) => (
              <TouchableOpacity key={value} style={[styles.card, origin === value && styles.cardOn]} onPress={() => setOrigin(value)}>
                <Text style={styles.cardTitle}>{value === "MANUAL" ? "Add manually" : value === "MLS" ? "Search MLS" : "Historical listing"}</Text>
                <Text style={styles.meta}>{value === "MANUAL" ? "Never written into the MLS inventory" : "Uses the listing record"}</Text>
              </TouchableOpacity>
            ))}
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
          </View>
        ) : null}
        {step === 2 ? (
          <View>
            <TouchableOpacity style={styles.primary} onPress={() => void findComps()}><Text style={styles.primaryText}>Find comparables</Text></TouchableOpacity>
            {comps.map((comp) => (
              <TouchableOpacity key={comp.mlsNumber} style={styles.card} onPress={() => setComps(comps.filter((item) => item.mlsNumber !== comp.mlsNumber))}>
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
            {comps.filter((comp) => comp.role === "SOLD").map((comp, index) => (
              <View key={comp.mlsNumber} style={styles.card}>
                <Text>{comp.property.addressLine}</Text>
                <Field
                  label="Adjustment dollars"
                  value={comp.adjustmentAmount == null ? "" : String(comp.adjustmentAmount)}
                  onChange={(value) => {
                    const next = [...comps];
                    const match = next.findIndex((item) => item.mlsNumber === comp.mlsNumber);
                    if (match < 0) return;
                    next[match] = { ...comp, adjustmentAmount: value.trim() === "" ? undefined : Number(value) };
                    setComps(next);
                  }}
                />
                <Field
                  label="Reason"
                  value={comp.adjustmentReason ?? ""}
                  onChange={(value) => {
                    const next = [...comps];
                    const match = next.findIndex((item) => item.mlsNumber === comp.mlsNumber);
                    if (match < 0) return;
                    next[match] = { ...comp, adjustmentReason: value };
                    setComps(next);
                  }}
                />
                <Text style={styles.meta}>{index + 1}</Text>
              </View>
            ))}
            <TouchableOpacity style={styles.primary} onPress={() => { void saveEdits(); setStep(4); }}><Text style={styles.primaryText}>Save and price</Text></TouchableOpacity>
          </View>
        ) : null}
        {step === 4 ? (
          <View>
            <Text style={styles.cardTitle}>{sold.length === 0 ? "There are not enough sold comparables to calculate a valuation." : `${sold.length} sold comparables with a sold price.`}</Text>
            <Field label="Recommended list price" value={price} onChange={setPrice} />
            <Field label="Reasoning" value={note} onChange={setNote} />
            <TouchableOpacity style={styles.primary} onPress={() => { void saveEdits(); setStep(5); }}><Text style={styles.primaryText}>Save and preview</Text></TouchableOpacity>
          </View>
        ) : null}
        {step === 5 ? (
          <View style={styles.preview}>
            <Text style={styles.previewTitle}>{address || "Subject property"}</Text>
            <Text style={styles.meta}>{sold.length === 0 ? "No automated value is shown." : "Sold evidence is on this draft."}</Text>
            <Text>Agent recommendation: {price.trim() ? `$${Number(price).toLocaleString()}` : "Not set"}</Text>
            <TouchableOpacity style={styles.primary} onPress={() => setStep(6)}><Text style={styles.primaryText}>Continue to delivery</Text></TouchableOpacity>
          </View>
        ) : null}
        {step === 6 ? (
          <View>
            <Text style={styles.meta}>{token ? `Share token ${token}` : "Save a draft to create the share link."}</Text>
            <TouchableOpacity style={styles.secondary} onPress={() => {
              if (!shareUrl) return;
              const payload = cmaNativeShare({ address, url: shareUrl });
              void Share.share({ title: payload.title, message: payload.text, url: payload.url });
            }}><Text>Share link</Text></TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => {
              if (!shareUrl) return;
              void Linking.openURL(cmaWhatsAppHref({ url: shareUrl, address }));
            }}><Text>WhatsApp</Text></TouchableOpacity>
          </View>
        ) : null}
        {message ? <Text style={styles.meta}>{message}</Text> : null}
      </ScrollView>
    </View>
  );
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
  primary: { backgroundColor: "#0f766e", borderRadius: 10, padding: 12, marginTop: 8 },
  primaryText: { color: "#fff", textAlign: "center" },
  secondary: { backgroundColor: "#fff", borderRadius: 10, padding: 12, marginTop: 8 },
  field: { marginTop: 8 },
  input: { backgroundColor: "#fff", borderRadius: 8, padding: 10, marginTop: 4 },
  preview: { backgroundColor: "#1c1917", borderRadius: 16, padding: 16 },
  previewTitle: { color: "#fff", fontSize: 24 },
});
