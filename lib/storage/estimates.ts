import type { Estimate, SavedEstimate } from "@/types/estimate";

export const ESTIMATE_STORAGE_KEY = "durata-estimates-v1";

export function parseSavedEstimates(raw: string | null): SavedEstimate[] {
  try {
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function serializeSavedEstimates(estimates: SavedEstimate[]) {
  return JSON.stringify(estimates);
}

export function toSavedEstimate(estimate: Estimate): SavedEstimate {
  return {
    id: estimate.id,
    status: estimate.status,
    projectName: estimate.projectName,
    location: estimate.location,
    date: estimate.date,
    updatedAt: estimate.updatedAt,
    estimate,
  };
}
