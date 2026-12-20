/**
 * HazeLink — Unified API Adapter
 *
 * Uses the configured AWS API Gateway base URL (VITE_API_BASE_URL) when present,
 * and falls back to the local in-memory demonstration adapter otherwise.
 * No AWS credentials, tokens, or account IDs are embedded in the frontend.
 */
import {
  fetchRoutesLocal,
  fetchStopStatusApi,
  submitObservationLocal,
  getReporterId,
} from "./localApi";

export interface RouteStop {
  stopId: string;
  name: string;
  routeId: string;
}

export interface RouteItem {
  routeId: string;
  name: string;
  description: string;
  stops: RouteStop[];
}

export interface StopStatusDetails {
  status: string;
  evidenceStrength: number;
  contributorCount: number;
  latestObservationAt: string;
  explanation: string;
  recentObservations: {
    reportId: string;
    eventType: string;
    reporterId: string;
    receivedAt: string;
    isDemonstrationData: boolean;
  }[];
}

export interface SubmitObservationResult {
  reportId: string;
  accepted: boolean;
  status: string;
  evidenceStrength: number;
  explanation: string;
  receivedAt: string;
}

const rawApiBaseUrl: string =
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL || "").trim();

export const API_BASE_URL = rawApiBaseUrl.replace(/\/+$/, "");

export function isAwsApiConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

export { getReporterId };

export async function fetchRoutes(): Promise<{ routes: RouteItem[] }> {
  if (!isAwsApiConfigured()) {
    return fetchRoutesLocal();
  }

  const response = await fetch(`${API_BASE_URL}/routes`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to load routes (${response.status})`);
  }

  return (await response.json()) as { routes: RouteItem[] };
}

export async function fetchStopStatus(stopId: string): Promise<StopStatusDetails> {
  if (!isAwsApiConfigured()) {
    return fetchStopStatusApi(stopId);
  }

  const response = await fetch(
    `${API_BASE_URL}/stops/${encodeURIComponent(stopId)}/status`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to load status for ${stopId} (${response.status})`);
  }

  const data = (await response.json()) as Partial<StopStatusDetails>;
  return {
    status: data.status || "UNKNOWN",
    evidenceStrength: data.evidenceStrength ?? 0,
    contributorCount: data.contributorCount ?? 0,
    latestObservationAt: data.latestObservationAt || "",
    explanation: data.explanation || "No recent observations available",
    recentObservations: Array.isArray(data.recentObservations)
      ? data.recentObservations
      : [],
  };
}

export async function submitObservation(
  routeId: string,
  stopId: string,
  eventType: string,
  reporterId: string
): Promise<SubmitObservationResult> {
  if (!isAwsApiConfigured()) {
    return submitObservationLocal(routeId, stopId, eventType, reporterId);
  }

  const response = await fetch(`${API_BASE_URL}/observations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      routeId,
      stopId,
      eventType,
      reporterId,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<SubmitObservationResult> & {
    error?: string;
    message?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.message || data.error || `Observation submission failed (${response.status})`
    );
  }

  return {
    reportId: data.reportId || "",
    accepted: data.accepted ?? true,
    status: data.status || "PENDING",
    evidenceStrength: data.evidenceStrength ?? 0,
    explanation:
      data.explanation || "Observation received and queued for processing.",
    receivedAt: data.receivedAt || new Date().toISOString(),
  };
}
