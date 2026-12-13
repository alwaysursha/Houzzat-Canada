/**
 * Stage 5.12B — native CMA PDF save/share bridge.
 */

import { NativeModules } from "react-native";

export { arrayBufferToBase64 } from "./cma-pdf-bytes";

type HouzzatProPdfModule = {
  savePdf(filename: string, base64: string): Promise<string>;
  sharePdf(filename: string, base64: string): Promise<string>;
  printPdf?(filename: string, base64: string): Promise<boolean>;
};

function getModule(): HouzzatProPdfModule | null {
  const mod = NativeModules.HouzzatProPdf as HouzzatProPdfModule | undefined;
  if (!mod || typeof mod.savePdf !== "function") return null;
  return mod;
}

export async function saveCmaPdfToDevice(
  filename: string,
  base64: string,
): Promise<{ ok: true; uri: string } | { ok: false; message: string }> {
  const mod = getModule();
  if (!mod) {
    return { ok: false, message: "PDF save is not available on this build" };
  }
  try {
    const uri = await mod.savePdf(filename, base64);
    return { ok: true, uri };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Couldn't save PDF",
    };
  }
}

export async function shareCmaPdf(
  filename: string,
  base64: string,
): Promise<{ ok: true; uri: string } | { ok: false; message: string }> {
  const mod = getModule();
  if (!mod) {
    return { ok: false, message: "PDF share is not available on this build" };
  }
  try {
    const uri = await mod.sharePdf(filename, base64);
    return { ok: true, uri };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Couldn't share PDF",
    };
  }
}

export async function printCmaPdf(
  filename: string,
  base64: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const mod = getModule();
  if (!mod || typeof mod.printPdf !== "function") {
    return { ok: false, message: "Printing is not available on this build" };
  }
  try {
    await mod.printPdf(filename, base64);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Couldn't open printing",
    };
  }
}

