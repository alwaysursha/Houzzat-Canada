/**
 * Stage 5.2 — Native More / Account hub (Instant Shell More + account identity).
 *
 * Visual authority: Stage 4.3B More tab cards + drawer identity.
 * No redesign — only makes account/workspace/logout rows accurate and wired.
 */

import React, { useEffect, useState } from "react";
import {
  Alert,
  Image,
  NativeModules,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { mobileApiClient } from "../api/client";
import {
  avatarDataUri,
  cacheGeneration,
  clearAuthenticatedAvatarCache,
  classifyAvatarUrl,
  currentAvatarAllowance,
  readAuthenticatedAvatar,
  rememberAuthenticatedAvatar,
  sniffAvatarMime,
} from "../lib/authenticated-avatar";
import { configuredStagingWebOrigin, isDevFlavor } from "../lib/variant-flags";
import { AccountPhotoEditor } from "../components/AccountPhotoEditor";
import { ServiceAreasCard } from "../components/ServiceAreasCard";
import { clearTeamCache } from "../lib/lead-tab-cache";
import { photoBytesFromBase64, uploadProfilePhoto } from "../lib/photo-upload";
import {
  MORE_UTILITY_META,
  type MoreUtilityId,
} from "../lib/more-utility-meta";
import type { WebCrmModuleId } from "../lib/web-crm-session";
import { mobileAuthController } from "../state/auth-controller";

type PhotoPicker = {
  pick?: () => Promise<{ path?: string; mimeType?: string } | null>;
  readBase64?: (path: string) => Promise<string>;
  readSize?: (path: string) => Promise<{ width?: number; height?: number }>;
  cropPortrait?: (
    path: string,
    focusX: number,
    focusY: number,
    focusW: number,
  ) => Promise<{ path?: string }>;
  persistPortrait?: (path: string) => Promise<string>;
  savedPortrait?: () => Promise<string | null>;
  clearPortrait?: () => Promise<boolean>;
};

function photoPicker(): PhotoPicker | null {
  try {
    const picker = NativeModules.HouzzatProPhoto as PhotoPicker | undefined;
    if (
      typeof picker?.pick !== "function" ||
      typeof picker.readBase64 !== "function" ||
      typeof picker.readSize !== "function" ||
      typeof picker.cropPortrait !== "function" ||
      typeof picker.persistPortrait !== "function" ||
      typeof picker.savedPortrait !== "function" ||
      typeof picker.clearPortrait !== "function"
    ) {
      return null;
    }
    return picker;
  } catch {
    return null;
  }
}

function labelText(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

type MoreHubScreenProps = {
  userId?: string | null;
  userEmail: string;
  userName?: string | null;
  avatarUrl?: string | null;
  userRole: string;
  brandDisplayName: string;
  workspaceId?: string | null;
  workspaceSlug?: string | null;
  hasMultipleWorkspaces: boolean;
  onChangeWorkspace: () => void;
  onSignOut: () => void;
  onReturnToCommandCentre?: () => void;
  onOpenAgentDesk?: () => void;
  onOpenUtility: (id: Exclude<MoreUtilityId, "account">) => void;
  onOpenTasks?: () => void;
  onOpenWebModule?: (id: WebCrmModuleId) => void;
};

export function MoreHubScreen({
  userId,
  userEmail,
  userName,
  avatarUrl,
  userRole,
  brandDisplayName,
  workspaceId,
  workspaceSlug,
  hasMultipleWorkspaces,
  onChangeWorkspace,
  onSignOut,
  onReturnToCommandCentre,
  onOpenAgentDesk,
  onOpenUtility,
  onOpenTasks,
}: MoreHubScreenProps) {
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [avatarRevision, setAvatarRevision] = useState(0);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [editor, setEditor] = useState<{
    path: string;
    width: number;
    height: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const shownAvatar = localAvatar === null ? avatarUrl : localAvatar || null;
  const canEditTeam = userRole === "OWNER" || userRole === "ADMIN";

  useEffect(() => {
    const picker = photoPicker();
    if (!picker?.savedPortrait) return;
    let cancelled = false;
    void picker.savedPortrait().then((path) => {
      if (!cancelled && typeof path === "string" && path) setPreviewPath(path);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const replacePhoto = async () => {
    const picker = photoPicker();
    if (!picker?.pick || !picker.readSize) {
      Alert.alert("Photo", "Photo upload is not available in this build.");
      return;
    }
    try {
      const picked = await picker.pick();
      if (!picked?.path) return;
      const size = await picker.readSize(picked.path);
      const width = size?.width ?? 0;
      const height = size?.height ?? 0;
      if (width < 400 || height < 500) {
        Alert.alert("Photo", "Use a photo at least 400×500 pixels.");
        return;
      }
      setUploadError(null);
      setUploadProgress(0);
      setEditor({ path: picked.path, width, height });
    } catch {
      Alert.alert("Photo", "Couldn’t open that photo.");
    }
  };

  const confirmPhoto = async (crop: { focusX: number; focusY: number; focusW: number }) => {
    const picker = photoPicker();
    if (!editor || !picker?.cropPortrait || !picker.readBase64 || !picker.persistPortrait || !workspaceId) {
      setUploadError("Photo upload is not available in this build.");
      return;
    }
    setUploading(true);
    setUploadError(null);
    setUploadProgress(0);
    try {
      const cropped = await picker.cropPortrait(
        editor.path,
        crop.focusX,
        crop.focusY,
        crop.focusW,
      );
      if (!cropped?.path) {
        setUploadError("Couldn’t prepare the photo.");
        setUploading(false);
        return;
      }
      const token = await mobileAuthController.ensureFreshAccessToken();
      if (!token) {
        setUploadError("Sign in again, then upload the photo.");
        setUploading(false);
        return;
      }
      const result = await uploadProfilePhoto({
        bytes: photoBytesFromBase64(await picker.readBase64(cropped.path)),
        token,
        workspaceId,
        onProgress: setUploadProgress,
      });
      if (!result.ok) {
        setUploadError(result.message);
        setUploading(false);
        return;
      }
      const kept = await picker.persistPortrait(cropped.path);
      clearAuthenticatedAvatarCache();
      clearTeamCache(workspaceId);
      await mobileAuthController.rememberProfilePhoto(result.url);
      setAvatarRevision((current) => current + 1);
      setLocalAvatar(result.url);
      setPreviewPath(typeof kept === "string" && kept ? kept : cropped.path);
      setEditor(null);
      setUploading(false);
    } catch {
      setUploadError("Couldn’t upload the photo.");
      setUploading(false);
    }
  };

  const removePhoto = async () => {
    try {
      const res = await mobileApiClient.request<{ image?: string | null }>("/profile/photo", {
        method: "DELETE",
      });
      if (!res.ok) {
        Alert.alert("Photo", res.message);
        return;
      }
      clearAuthenticatedAvatarCache();
      const picker = photoPicker();
      if (picker?.clearPortrait) await picker.clearPortrait();
      setPreviewPath(null);
      await mobileAuthController.rememberProfilePhoto(null);
      setAvatarRevision((current) => current + 1);
      setLocalAvatar("");
    } catch {
      Alert.alert("Photo", "Couldn’t remove the photo.");
    }
  };

  const handleSignOut = () => {
    Alert.alert(
      "Sign Out",
      "Are you sure you want to sign out of HouzzatPRO?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign Out", style: "destructive", onPress: onSignOut },
      ],
    );
  };

  return (
    <View style={styles.scroll}>
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.card}>
        <Text style={styles.cardSectionTitle}>User Profile</Text>
        <View style={styles.profileHead}>
          {previewPath ? (
            <Image
              source={{ uri: `file://${previewPath}` }}
              style={styles.avatar}
              resizeMode="cover"
            />
          ) : (
            <ProfileAvatar
              name={userName}
              url={shownAvatar}
              userId={userId}
              workspaceId={workspaceId}
              revision={avatarRevision}
            />
          )}
          <View style={styles.profileCopy}>
            <Text style={styles.profileName} numberOfLines={1}>
              {labelText(userName, "Agent") || "Agent"}
            </Text>
            <Text style={styles.cardHint} numberOfLines={1}>
              {labelText(userEmail)}
            </Text>
          </View>
        </View>
        {photoPicker() ? (
          <View style={styles.profileHead}>
            <TouchableOpacity onPress={() => void replacePhoto()}>
              <Text style={styles.cardSectionTitle}>Replace photo</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void removePhoto()}>
              <Text style={styles.cardHint}>Remove photo</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.cardHint}>
            Photo replacement is in this source build. The installed app needs a new build before the picker is available.
          </Text>
        )}
        {userName ? (
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Name:</Text>
            <Text style={styles.infoVal}>{labelText(userName)}</Text>
          </View>
        ) : null}
        <View style={styles.infoRow}>
          <Text style={styles.infoKey}>Email:</Text>
          <Text style={styles.infoVal}>{labelText(userEmail)}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoKey}>Role:</Text>
          <View style={styles.rolePillSmall}>
            <Text style={styles.rolePillSmallText}>{labelText(userRole, "AGENT")}</Text>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardSectionTitle}>In HouzzatPRO</Text>
        <Text style={styles.cardHint}>
          Tasks and team stay in the app and use the same records as the website.
        </Text>
        {onOpenTasks ? (
          <TouchableOpacity style={styles.webRow} onPress={onOpenTasks}>
            <Text style={styles.webRowText}>Tasks</Text>
            <Text style={styles.cardHint}>Assign and review tasks for this workspace.</Text>
          </TouchableOpacity>
        ) : null}
        {canEditTeam ? (
          <TouchableOpacity style={styles.webRow} onPress={() => onOpenUtility("team")}>
            <Text style={styles.webRowText}>Team</Text>
            <Text style={styles.cardHint}>Open another agent from the workspace roster.</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ServiceAreasCard />

      <View style={styles.card}>
        <Text style={styles.cardSectionTitle}>Active Workspace</Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoKey}>Name:</Text>
          <Text style={styles.infoVal}>{labelText(brandDisplayName, "HouzzatPRO")}</Text>
        </View>
        {workspaceId ? (
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Workspace ID:</Text>
            <Text style={styles.infoValMono}>{labelText(workspaceId)}</Text>
          </View>
        ) : null}
        {workspaceSlug ? (
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Tenant Slug:</Text>
            <Text style={styles.infoValMono}>{labelText(workspaceSlug)}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardSectionTitle}>Agent utilities</Text>
        <Text style={styles.cardHint}>
          Same destinations as the More drawer. Full modules arrive in later
          native stages.
        </Text>
        {(
          Object.keys(MORE_UTILITY_META) as Array<
            Exclude<MoreUtilityId, "account">
          >
        ).map((id) => (
          <TouchableOpacity
            key={id}
            style={styles.utilityRow}
            activeOpacity={0.8}
            onPress={() => onOpenUtility(id)}
            accessibilityRole="button"
            accessibilityLabel={MORE_UTILITY_META[id].title}
          >
            <Text style={styles.utilityLabel}>
              {MORE_UTILITY_META[id].title}
            </Text>
            <Text style={styles.utilityChevron}>›</Text>
          </TouchableOpacity>
        ))}
      </View>

      {onReturnToCommandCentre ? (
        <TouchableOpacity
          style={styles.actionBtnSecondary}
          activeOpacity={0.85}
          onPress={onReturnToCommandCentre}
        >
          <Text style={styles.actionBtnSecondaryText}>
            ← Return to Command Centre
          </Text>
        </TouchableOpacity>
      ) : null}

      {onOpenAgentDesk ? (
        <TouchableOpacity
          style={styles.actionBtnPrimary}
          activeOpacity={0.85}
          onPress={onOpenAgentDesk}
        >
          <Text style={styles.actionBtnPrimaryText}>
            👤 Open Personal Agent Desk
          </Text>
        </TouchableOpacity>
      ) : null}

      {hasMultipleWorkspaces ? (
        <TouchableOpacity
          style={styles.actionBtnSecondary}
          activeOpacity={0.85}
          onPress={onChangeWorkspace}
        >
          <Text style={styles.actionBtnSecondaryText}>
            ⇄ Switch Workspace
          </Text>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        style={styles.signOutBtn}
        activeOpacity={0.85}
        onPress={handleSignOut}
      >
        <Text style={styles.signOutBtnText}>Sign Out of HouzzatPRO</Text>
      </TouchableOpacity>
    </ScrollView>
    {editor ? (
      <AccountPhotoEditor
        uri={`file://${editor.path}`}
        naturalWidth={editor.width}
        naturalHeight={editor.height}
        uploading={uploading}
        progress={uploadProgress}
        error={uploadError}
        onCancel={() => {
          if (uploading) return;
          setEditor(null);
          setUploadError(null);
        }}
        onUse={(crop) => void confirmPhoto(crop)}
      />
    ) : null}
    </View>
  );
}

function ProfileAvatar({
  name,
  url,
  userId,
  workspaceId,
  revision,
}: {
  name?: string | null;
  url?: string | null;
  userId?: string | null;
  workspaceId?: string | null;
  revision: number;
}) {
  const [failed, setFailed] = useState(false);
  const [privateUri, setPrivateUri] = useState<string | null>(null);
  const safeName = typeof name === "string" ? name.trim() : "";
  const safeUrl = typeof url === "string" ? url : null;
  const allowance = currentAvatarAllowance({
    devFlavor: isDevFlavor(),
    configuredOrigin: configuredStagingWebOrigin(),
  });
  const kind = classifyAvatarUrl({
    url: safeUrl,
    devFlavor: allowance.devFlavor,
    allowedOrigin: allowance.allowedOrigin,
  });
  const initial = (safeName[0] || "A").toUpperCase();

  useEffect(() => {
    if (kind !== "authenticated" || !userId || !workspaceId) {
      setPrivateUri(null);
      return;
    }
    const cached = readAuthenticatedAvatar({ userId, workspaceId, revision });
    if (cached) {
      setPrivateUri(cached);
      setFailed(false);
      return;
    }
    const started = cacheGeneration();
    let cancelled = false;
    void mobileApiClient.request<ArrayBuffer>("/profile/photo", { binary: true }).then((res) => {
      if (cancelled || !res.ok || !(res.data instanceof ArrayBuffer)) return;
      const bytes = new Uint8Array(res.data);
      if (bytes.byteLength > 5 * 1024 * 1024) return;
      const mime = sniffAvatarMime(bytes);
      if (!mime) {
        setFailed(true);
        return;
      }
      let dataUri: string;
      try {
        dataUri = avatarDataUri(bytes, mime);
      } catch {
        if (!cancelled) setFailed(true);
        return;
      }
      const stored = rememberAuthenticatedAvatar({
        userId,
        workspaceId,
        revision,
        startedGeneration: started,
        dataUri,
      });
      if (!stored || cancelled) return;
      setPrivateUri(stored);
      setFailed(false);
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [kind, revision, url, userId, workspaceId]);

  const safe = kind === "public" ? safeUrl : kind === "authenticated" ? privateUri : null;
  if (!safe || failed) {
    return (
      <View style={styles.avatarFallback}>
        <Text style={styles.avatarInitial}>{initial}</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri: safe }}
      style={styles.avatar}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  profileHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  profileCopy: {
    flex: 1,
    gap: 2,
  },
  profileName: {
    fontSize: 18,
    fontWeight: "800",
    color: "#152336",
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#E7F6EF",
    overflow: "hidden",
  },
  avatarFallback: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#E7F6EF",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0F6B4C",
  },
  scroll: {
    flex: 1,
    backgroundColor: "#F5F7FA",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 12,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    padding: 16,
    gap: 10,
  },
  cardSectionTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#1E2A38",
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  cardHint: {
    fontSize: 12,
    color: "#64748B",
    lineHeight: 17,
    marginBottom: 4,
  },
  webRow: {
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  webRowText: {
    color: "#0F6B4C",
    fontSize: 14,
    fontWeight: "700",
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  infoKey: {
    fontSize: 13,
    color: "#64748B",
    fontWeight: "600",
  },
  infoVal: {
    flex: 1,
    textAlign: "right",
    fontSize: 13,
    color: "#1E2A38",
    fontWeight: "600",
  },
  infoValMono: {
    flex: 1,
    textAlign: "right",
    fontSize: 11,
    color: "#475569",
    fontWeight: "600",
  },
  rolePillSmall: {
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rolePillSmallText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0F766E",
  },
  utilityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  utilityLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1E2A38",
  },
  utilityChevron: {
    fontSize: 18,
    color: "#94A3B8",
    fontWeight: "400",
  },
  actionBtnSecondary: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  actionBtnSecondaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1E2A38",
  },
  actionBtnPrimary: {
    backgroundColor: "#0F766E",
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  actionBtnPrimaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  signOutBtn: {
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    marginTop: 4,
  },
  signOutBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#B91C1C",
  },
});
