"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createEmailHeadshotFile } from "@/lib/tenancy/branding-assets/email-headshot";
import {
  canonicalPortraitCircleCrop,
  PORTRAIT_ACCEPTED_TYPES,
  PORTRAIT_JPEG_QUALITY,
  PORTRAIT_OUTPUT_HEIGHT,
  PORTRAIT_OUTPUT_WIDTH,
  PORTRAIT_SOURCE_MAX_BYTES,
  PORTRAIT_STAGE_HEIGHT,
  PORTRAIT_STAGE_WIDTH,
  clampPortraitCircle,
  fittedImageBox,
  initialPortraitCircle,
  portraitDestRect,
  portraitFocusFromCircle,
  type PortraitCircle,
} from "@/lib/tenancy/branding-assets/portrait-crop";

const AGENT_PHOTO_ENDPOINT = "/api/agent/profile/photo";

type Draft = {
  url: string;
  naturalWidth: number;
  naturalHeight: number;
  circle: PortraitCircle;
};

type UploadResult = {
  url: string | null;
  syncedBrandingPortrait?: boolean;
};

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = url;
  });
}

async function exportPortraitJpeg(draft: Draft): Promise<File> {
  const img = await loadImage(draft.url);
  const box = fittedImageBox(draft.naturalWidth, draft.naturalHeight);
  const focus = portraitFocusFromCircle(box, draft.circle);
  const dest = portraitDestRect(img.naturalWidth, img.naturalHeight, focus);
  const canvas = document.createElement("canvas");
  canvas.width = PORTRAIT_OUTPUT_WIDTH;
  canvas.height = PORTRAIT_OUTPUT_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PORTRAIT_OUTPUT_WIDTH, PORTRAIT_OUTPUT_HEIGHT);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, dest.left, dest.top, dest.width, dest.height);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (next) => (next ? resolve(next) : reject(new Error("Export failed"))),
      "image/jpeg",
      PORTRAIT_JPEG_QUALITY,
    );
  });
  return new File([blob], "agent-profile.jpg", { type: "image/jpeg" });
}

async function maybeCreateEmailHeadshot(profileFile: File): Promise<File | null> {
  const url = URL.createObjectURL(profileFile);
  try {
    const img = await loadImage(url);
    return await createEmailHeadshotFile(img, canonicalPortraitCircleCrop());
  } catch (error) {
    console.warn("[agent-portrait] email headshot generation failed", error);
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function requestPhoto(
  method: "POST" | "DELETE",
  endpoint: string,
  body: FormData | string | undefined,
  onProgress: (fraction: number) => void,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, endpoint);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.timeout = 30000;
    if (typeof body === "string") {
      xhr.setRequestHeader("Content-Type", "application/json");
    }
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      onProgress(Math.max(0, Math.min(1, event.loaded / event.total)));
    };
    xhr.onload = () => {
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(xhr.responseText) as Record<string, unknown>;
      } catch {
        payload = {};
      }
      resolve({ status: xhr.status, payload });
    };
    xhr.onerror = () => reject(new Error("Couldn’t upload the photo."));
    xhr.ontimeout = () => reject(new Error("The upload took too long."));
    xhr.send(body);
  });
}

function readUpload(payload: Record<string, unknown>): UploadResult {
  const nested =
    payload.data && typeof payload.data === "object"
      ? (payload.data as Record<string, unknown>)
      : null;
  const source = nested ?? payload;
  const urlValue = source.image ?? source.agentProfilePhotoUrl ?? source.photoUrl;
  const synced = source.syncedBrandingPortrait;
  return {
    url: typeof urlValue === "string" ? urlValue : urlValue === null ? null : null,
    syncedBrandingPortrait: typeof synced === "boolean" ? synced : undefined,
  };
}

function readError(payload: Record<string, unknown>, fallback: string) {
  const message = payload.error ?? payload.message;
  return typeof message === "string" && message.trim() ? message : fallback;
}

/**
 * Same portrait result as the Agent Mobile App: a 1200×1600 JPEG whose width
 * is the chosen circle. Posts through the existing profile-photo API.
 */
export function AgentPortraitFocusUploader({
  photoUrl,
  userId,
  endpoint = AGENT_PHOTO_ENDPOINT,
  disabled = false,
  onUploaded,
}: {
  photoUrl: string | null;
  /** Target agent userId when a manager edits another member; omit for self. */
  userId?: string;
  /** Override only for an authorized route that stores the same profile photo. */
  endpoint?: string;
  /** @deprecated Kept for call-site compatibility; CRM auth uses session workspace. */
  workspaceId?: string;
  disabled?: boolean;
  onUploaded: (nextUrl: string | null, result?: UploadResult) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (draft?.url.startsWith("blob:")) URL.revokeObjectURL(draft.url);
    };
  }, [draft?.url]);

  function closeDraft() {
    setDraft((current) => {
      if (current?.url.startsWith("blob:")) URL.revokeObjectURL(current.url);
      return null;
    });
    setProgress(0);
    setError(null);
  }

  async function onFile(file: File) {
    setError(null);
    if (file.size > PORTRAIT_SOURCE_MAX_BYTES) {
      setError("Photo must be 5 MB or smaller.");
      return;
    }
    if (
      !PORTRAIT_ACCEPTED_TYPES.includes(
        file.type as (typeof PORTRAIT_ACCEPTED_TYPES)[number],
      )
    ) {
      setError("Use a JPEG, PNG, or WebP photo.");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      if (img.naturalWidth < 1 || img.naturalHeight < 1) {
        URL.revokeObjectURL(url);
        setError("Could not read that image.");
        return;
      }
      const box = fittedImageBox(img.naturalWidth, img.naturalHeight);
      setDraft({
        url,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        circle: initialPortraitCircle(box),
      });
    } catch {
      URL.revokeObjectURL(url);
      setError("Could not read that image.");
    }
  }

  function resizeCircle(delta: number) {
    setDraft((current) => {
      if (!current) return current;
      const box = fittedImageBox(current.naturalWidth, current.naturalHeight);
      return {
        ...current,
        circle: clampPortraitCircle(
          box,
          current.circle.cx,
          current.circle.cy,
          current.circle.d + delta,
        ),
      };
    });
  }

  async function confirmCrop() {
    if (!draft) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    try {
      const file = await exportPortraitJpeg(draft);
      const emailHeadshot = await maybeCreateEmailHeadshot(file);
      const body = new FormData();
      body.set("file", file);
      if (emailHeadshot) body.set("emailHeadshot", emailHeadshot);
      if (endpoint === AGENT_PHOTO_ENDPOINT && userId?.trim()) {
        body.set("userId", userId.trim());
      }
      const response = await requestPhoto("POST", endpoint, body, setProgress);
      if (response.status < 200 || response.status >= 300 || response.payload.ok === false) {
        setError(readError(response.payload, "Couldn’t save the photo."));
        return;
      }
      const result = readUpload(response.payload);
      if (!result.url) {
        setError("Couldn’t save the photo.");
        return;
      }
      setProgress(1);
      onUploaded(result.url, result);
      closeDraft();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this photo.");
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    if (!photoUrl || disabled) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    try {
      const response = await requestPhoto(
        "DELETE",
        endpoint,
        endpoint === AGENT_PHOTO_ENDPOINT && userId?.trim()
          ? JSON.stringify({ userId: userId.trim() })
          : undefined,
        setProgress,
      );
      if (response.status < 200 || response.status >= 300 || response.payload.ok === false) {
        setError(readError(response.payload, "Could not remove photo."));
        return;
      }
      const result = readUpload(response.payload);
      onUploaded(result.url, result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove photo.");
    } finally {
      setBusy(false);
    }
  }

  const box = draft
    ? fittedImageBox(draft.naturalWidth, draft.naturalHeight)
    : null;

  return (
    <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-canopy">
        Profile photo
      </p>
      <p className="mt-1 text-sm text-ink/55">
        One photograph for the website, CRM, mobile app, and email signature.
        Enlarge the circle to keep the full portrait, including a signature.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-4">
        <div className="relative aspect-[3/4] w-28 overflow-hidden rounded-2xl bg-mist">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-top"
            />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center px-2 text-center text-[11px] text-ink/35">
              No photo
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={PORTRAIT_ACCEPTED_TYPES.join(",")}
            className="sr-only"
            disabled={disabled || busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void onFile(file);
            }}
          />
          <Button
            type="button"
            disabled={disabled || busy}
            onClick={() => inputRef.current?.click()}
          >
            {photoUrl ? "Replace photo" : "Upload photo"}
          </Button>
          {photoUrl ? (
            <Button
              type="button"
              variant="secondary"
              disabled={disabled || busy}
              onClick={() => void removePhoto()}
            >
              Remove photo
            </Button>
          ) : null}
        </div>
      </div>
      {busy && !draft ? (
        <Progress fraction={progress} />
      ) : null}
      {error && !draft ? (
        <p className="mt-3 text-sm text-[#b91c1c]">{error}</p>
      ) : null}

      {draft && box ? (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-ink/50 px-4 py-6 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="agent-portrait-crop-title"
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl"
          >
            <h2
              id="agent-portrait-crop-title"
              className="font-display text-xl text-ink"
            >
              Adjust photo
            </h2>
            <p className="mt-1 text-sm text-ink/55">
              Drag the circle to position the portrait. Its width is the saved
              photograph. Make it large enough to keep a signature.
            </p>

            <div
              className="relative mx-auto mt-4 overflow-hidden rounded-xl bg-ink"
              style={{ width: PORTRAIT_STAGE_WIDTH, height: PORTRAIT_STAGE_HEIGHT }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={draft.url}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{
                  left: box.left,
                  top: box.top,
                  width: box.drawnW,
                  height: box.drawnH,
                }}
              />
              <div
                className="absolute touch-none rounded-full border-[3px] border-white bg-white/10"
                style={{
                  left: draft.circle.cx - draft.circle.d / 2,
                  top: draft.circle.cy - draft.circle.d / 2,
                  width: draft.circle.d,
                  height: draft.circle.d,
                }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  dragRef.current = {
                    pointerId: event.pointerId,
                    startX: event.clientX,
                    startY: event.clientY,
                    originX: draft.circle.cx,
                    originY: draft.circle.cy,
                  };
                }}
                onPointerMove={(event) => {
                  const drag = dragRef.current;
                  if (!drag || drag.pointerId !== event.pointerId) return;
                  setDraft((current) => {
                    if (!current) return current;
                    const frame = fittedImageBox(
                      current.naturalWidth,
                      current.naturalHeight,
                    );
                    return {
                      ...current,
                      circle: clampPortraitCircle(
                        frame,
                        drag.originX + (event.clientX - drag.startX),
                        drag.originY + (event.clientY - drag.startY),
                        current.circle.d,
                      ),
                    };
                  });
                }}
                onPointerUp={(event) => {
                  if (dragRef.current?.pointerId === event.pointerId) {
                    dragRef.current = null;
                  }
                }}
                onPointerCancel={() => {
                  dragRef.current = null;
                }}
              />
            </div>

            <div className="mt-4 flex items-center justify-center gap-4">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => resizeCircle(-18)}
              >
                −
              </Button>
              <span className="text-xs font-semibold text-ink/70">Circle size</span>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => resizeCircle(18)}
              >
                +
              </Button>
            </div>

            {busy ? <Progress fraction={progress} /> : null}
            {error ? (
              <p className="mt-3 text-sm text-[#b91c1c]">{error}</p>
            ) : null}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={closeDraft}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() => void confirmCrop()}
              >
                {busy ? "Saving…" : "Save photo"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Progress({ fraction }: { fraction: number }) {
  const width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
  return (
    <div className="mt-3">
      <div className="h-1.5 overflow-hidden rounded-full bg-mist">
        <div className="h-full bg-canopy" style={{ width }} />
      </div>
      <p className="mt-1 text-xs text-ink/55">{Math.round(fraction * 100)}%</p>
    </div>
  );
}
