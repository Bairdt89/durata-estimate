"use client";

import { useEffect, useState } from "react";
import { EstimateBuilder } from "@/components/estimating/EstimateBuilder";

const TAKEOFF_TO_ESTIMATE_STORAGE_KEY = "durata_takeoff_to_estimate";
const PENDING_TAKEOFF_STORAGE_KEY = "durata_pending_takeoff_import";

export default function EstimateBuilderPage() {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    try {
      const pendingTakeoff = window.localStorage.getItem(
        TAKEOFF_TO_ESTIMATE_STORAGE_KEY,
      );

      if (pendingTakeoff) {
        window.localStorage.setItem(PENDING_TAKEOFF_STORAGE_KEY, pendingTakeoff);
        window.localStorage.removeItem(TAKEOFF_TO_ESTIMATE_STORAGE_KEY);
      }
    } catch {
      // Keep the estimator usable even if browser storage is unavailable.
    } finally {
      setIsReady(true);
    }
  }, []);

  if (!isReady) {
    return null;
  }

  return <EstimateBuilder />;
}
