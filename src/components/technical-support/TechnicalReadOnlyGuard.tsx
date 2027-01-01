"use client";

import { useEffect } from "react";

export function TechnicalReadOnlyGuard() {
  useEffect(() => {
    if (document.body.dataset.technicalReadonly !== "true") return;

    const onSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const method = (form.getAttribute("method") || "get").toLowerCase();
      if (method !== "get") {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
  }, []);

  return null;
}
