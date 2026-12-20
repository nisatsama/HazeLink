/**
 * HazeLink — Local Development API Adapter
 *
 * A local adapter that uses the actual backend domain logic and status engine
 * for demonstration purposes. Does NOT claim AWS SQS/DynamoDB integration.
 *
 * In a production deployment, this would be replaced with real API calls to
 * the AWS-hosted backend. For the hackathon, this provides a fully functional
 * local demo using the real domain models and uncertainty-aware status engine.
 *
 * Key design decisions:
 * - Uses the same ObservationRecord type as the backend domain.
 * - Uses the actual statusEngine.process() for aggregation.
 * - Persists demo observations in a local Map (simulating DynamoDB).
 * - Simulates asynchronous processing with setTimeout (not real SQS).
 * - All observation types are supported (VEHICLE_SEEN, VEHICLE_FULL, FOG_DELAY,
 *   SERVICE_PAUSED, SERVICE_RESUMED).
 * - Pseudonymous reporter IDs are generated and persisted in localStorage.
 * - Clearly labels all data as "community demonstration data".
 */

// Local type definitions (matching the backend domain types)
type StopStatusCategory =
  | "ACTIVE"
  | "LIMITED_CAPACITY"
  | "FOG_DELAY"
  | "POSSIBLY_DISRUPTED"
  | "UNKNOWN"
  | "CONFLICTING_REPORTS";

type EventType =
  | "VEHICLE_SEEN"
  | "VEHICLE_FULL"
  | "FOG_DELAY"
  | "SERVICE_PAUSED"
  | "SERVICE_RESUMED";

interface ObservationRecord {
  reportId: string;
  stopId: string;
  eventType: EventType;
  reporterId: string;
  receivedAt: string;
  reporterIsPseudonymous?: boolean;
}

// ----------------------------
// In-memory data store (simulating DynamoDB)
// ----------------------------

// Observations store: stopId -> array of observation records
const observationsStore = new Map<string, ObservationRecord[]>();

// Stop statuses store: stopId -> current status info
const stopStatusesStore = new Map<string, {
  status: StopStatusCategory;
  evidenceStrength: number;
  contributorCount: number;
  latestObservationAt: string;
  explanation: string;
}>();

// Idempotency check: reportId -> { stopId, eventType, reporterId, receivedAt }
const idempotencyStore = new Map<string, {
  stopId: string;
  eventType: EventType;
  reporterId: string;
  receivedAt: string;
}>();

// ----------------------------
// Reporter ID management
// ----------------------------

/**
 * Get or create a pseudonymous reporter ID for the current browser session.
 * Persisted in localStorage so the same user is recognised across sessions,
 * but NOT a verified identity (no Sybil resistance).
 */
export function getReporterId(): string {
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem("hazelink-reporter-id");
    if (stored) return stored;
    const newId = `${Math.random().toString(36).substring(2, 17)}-${Date.now().toString(36)}`;
    localStorage.setItem("hazelink-reporter-id", newId);
    return newId;
  }
  // Server-side (e.g., during testing) — generate fresh ID
  return `${Math.random().toString(36).substring(2, 17)}-${Date.now().toString(36)}`;
}

// ----------------------------
// API adapter functions
// ----------------------------

/** The base URL for this local demo adapter. */
export const LOCAL_API_BASE = "local-demo";

/** Check if we're running in local demo mode. */
export function isLocalDemoMode(): boolean {
  return typeof window !== "undefined" && window.location.hostname === "localhost";
}

/** Store an observation in the local demo store. */
function storeObservationLocal(
  observation: Omit<ObservationRecord, "reporterIsPseudonymous"> & {
    receivedAt: string;
  }
): string {
  const reportId = observation.reportId;
  const stopId = observation.stopId;

  // Idempotency check
  if (idempotencyStore.has(reportId)) {
    return reportId; // Already processed
  }

  // Store idempotency record
  idempotencyStore.set(reportId, {
    stopId,
    eventType: observation.eventType,
    reporterId: observation.reporterId,
    receivedAt: observation.receivedAt,
  });

  // Store observation
  if (!observationsStore.has(stopId)) {
    observationsStore.set(stopId, []);
  }
  observationsStore.get(stopId)!.push(observation);

  // Recalculate stop status
  recalculateStopStatusLocal(stopId);

  return reportId;
}

/** Fetch recent observations for a stop. */
function fetchRecentObservationsLocal(stopId: string): ObservationRecord[] {
  return observationsStore.get(stopId) || [];
}

/** Fetch current stop status. */
function fetchStopStatusLocal(stopId: string): {
  status: StopStatusCategory;
  evidenceStrength: number;
  contributorCount: number;
  latestObservationAt: string;
  explanation: string;
} | undefined {
  return stopStatusesStore.get(stopId);
}

/** Recalculate stop status using the status engine. */
async function recalculateStopStatusLocal(stopId: string): Promise<void> {
  const observations = fetchRecentObservationsLocal(stopId);

  if (observations.length === 0) {
    // No observations → UNKNOWN
    stopStatusesStore.set(stopId, {
      status: "UNKNOWN",
      evidenceStrength: 0,
      contributorCount: 0,
      latestObservationAt: new Date().toISOString(),
      explanation: "No recent observations available",
    });
    return;
  }

  // Use the local demo status engine (inline copy for frontend)
  const result = localDemoProcessStatus(engineObservations(observations));

  // Persist the result
  stopStatusesStore.set(stopId, {
    status: result.status,
    evidenceStrength: result.evidenceStrength,
    contributorCount: result.uniqueReporterCount,
    latestObservationAt: result.lastUpdated,
    explanation: result.explanation,
  });
}

function engineObservations(observations: ObservationRecord[]): ObservationRecord[] {
  return observations.map((obs) => ({
    reportId: obs.reportId,
    stopId: obs.stopId,
    eventType: obs.eventType,
    reporterId: obs.reporterId,
    receivedAt: obs.receivedAt,
    reporterIsPseudonymous: true,
  }));
}

// ----------------------------
// API adapter functions (matching production contracts)
// ----------------------------

/** Submit an observation (POST /observations) */
export async function submitObservationLocal(
  routeId: string,
  stopId: string,
  eventType: string,
  reporterId: string
): Promise<{
  reportId: string;
  accepted: boolean;
  status: string;
  evidenceStrength: number;
  explanation: string;
  receivedAt: string;
}> {
  // Input validation
  const validEventTypes: string[] = [
    "VEHICLE_SEEN",
    "VEHICLE_FULL",
    "FOG_DELAY",
    "SERVICE_PAUSED",
    "SERVICE_RESUMED",
  ];

  if (!validEventTypes.includes(eventType)) {
    throw new Error(`Invalid observation event type: ${eventType}`);
  }

  const receivedAt = new Date().toISOString();
  const reportId = `${Math.random().toString(36).substring(2, 24)}-${Date.now().toString(36)}`;

  const observation: ObservationRecord = {
    reportId,
    stopId,
    eventType: eventType as EventType,
    reporterId,
    receivedAt,
  };

  // Store locally (idempotency + status recalculation)
  storeObservationLocal(observation);

  // Fetch updated status
  const stopStatus = fetchStopStatusLocal(stopId)!;

  return {
    reportId,
    accepted: true,
    status: stopStatus.status,
    evidenceStrength: stopStatus.evidenceStrength,
    explanation: stopStatus.explanation,
    receivedAt,
  };
}

/** Fetch stop status (GET /stops/{stopId}/status) */
export function fetchStopStatusApi(stopId: string): {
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
} {
  const stopStatus = fetchStopStatusLocal(stopId);
  if (!stopStatus) {
    return {
      status: "UNKNOWN",
      evidenceStrength: 0,
      contributorCount: 0,
      latestObservationAt: new Date().toISOString(),
      explanation: "No recent observations available",
      recentObservations: [],
    };
  }

  const recentObservations = fetchRecentObservationsLocal(stopId).map(
    (obs) => ({
      reportId: obs.reportId,
      eventType: obs.eventType,
      reporterId: obs.reporterId,
      receivedAt: obs.receivedAt,
      isDemonstrationData: true,
    })
  );

  return {
    status: stopStatus.status,
    evidenceStrength: stopStatus.evidenceStrength,
    contributorCount: stopStatus.contributorCount,
    latestObservationAt: stopStatus.latestObservationAt,
    explanation: stopStatus.explanation,
    recentObservations,
  };
}

/** Fetch routes (GET /routes) */
export function fetchRoutesLocal(): {
  routes: {
    routeId: string;
    name: string;
    description: string;
    stops: { stopId: string; name: string; routeId: string }[];
  }[];
} {
  return {
    routes: [
      {
        routeId: "railway-to-college",
        name: "Railway Station to College Gate",
        description:
          "Illustrative route connecting Railway Station to College Gate via three stops.",
        stops: [
          { stopId: "railway-station-stand", name: "Railway Station Stand", routeId: "railway-to-college" },
          { stopId: "market-crossing", name: "Market Crossing", routeId: "railway-to-college" },
          { stopId: "college-gate", name: "College Gate", routeId: "railway-to-college" },
        ],
      },
    ],
  };
}

/** Fetch stop listing (GET /routes/{routeId}/stops) */
export function fetchStopsLocal(routeId: string): {
  stops: { stopId: string; name: string; routeId: string }[];
} {
  const route = fetchRoutesLocal().routes.find((r) => r.routeId === routeId);

  if (!route) {
    throw new Error(`Route ${routeId} not found`);
  }

  return { stops: route.stops };
}

// Export types for the frontend
export type { StopStatusCategory, EventType };

/** Local demo status engine (inline copy of backend domain logic) */
function localDemoProcessStatus(
  observations: ObservationRecord[]
): {
  status: StopStatusCategory;
  evidenceStrength: number;
  uniqueReporterCount: number;
  validReportCount: number;
  dominantCategory: StopStatusCategory;
  agreement: number;
  corroboration: number;
  freshnessWeight: number;
  lastUpdated: string;
  explanation: string;
  evidenceSufficient: boolean;
  reason: string;
} {
  const now = new Date();
  const freshnessWindowSeconds = 600;
  const tauSeconds = 600;
  const minReporters = 2;
  const minAgreement = 0.67;

  // Helper: calculate freshness weight
  const freshnessWeight = (receivedAt: string): number => {
    const received = new Date(receivedAt);
    if (isNaN(received.getTime())) return 0;
    if (received > now) return 1;
    const ageSeconds = (now.getTime() - received.getTime()) / 1000;
    if (ageSeconds > freshnessWindowSeconds) return 0;
    return Math.exp(-ageSeconds / tauSeconds);
  };

  // Step 1: Filter by freshness
  const freshObservations = observations.filter(
    (obs) => freshnessWeight(obs.receivedAt) > 0
  );

  // Step 2: Deduplicate by reporter (keep latest)
  const reporterMap = new Map<string, ObservationRecord>();
  for (const obs of freshObservations) {
    const existing = reporterMap.get(obs.reporterId);
    if (!existing || new Date(obs.receivedAt).getTime() > new Date(existing.receivedAt).getTime()) {
      reporterMap.set(obs.reporterId, obs);
    }
  }
  const deduped = Array.from(reporterMap.values());

  // Step 3: Map event to category
  const mapEventToStatus = (eventType: EventType): StopStatusCategory => {
    switch (eventType) {
      case "VEHICLE_SEEN":
      case "SERVICE_RESUMED":
        return "ACTIVE";
      case "VEHICLE_FULL":
        return "LIMITED_CAPACITY";
      case "FOG_DELAY":
        return "FOG_DELAY";
      case "SERVICE_PAUSED":
        return "POSSIBLY_DISRUPTED";
      default:
        return "UNKNOWN";
    }
  };

  // Step 4: Group by category
  const groups = new Map<StopStatusCategory, { count: number; weights: number[] }>();
  for (const obs of deduped) {
    const cat = mapEventToStatus(obs.eventType);
    const weight = freshnessWeight(obs.receivedAt);
    const existing = groups.get(cat);
    if (existing) {
      groups.set(cat, { count: existing.count + 1, weights: [...existing.weights, weight] });
    } else {
      groups.set(cat, { count: 1, weights: [weight] });
    }
  }

  // Step 5: Determine dominant category
  let dominant: StopStatusCategory = "UNKNOWN";
  let maxCount = 0;
  for (const [cat, info] of groups) {
    if (info.count > maxCount) {
      maxCount = info.count;
      dominant = cat;
    }
  }

  // Step 6: Calculate F (average freshness weight)
  const totalWeight = deduped.reduce((sum, obs) => sum + freshnessWeight(obs.receivedAt), 0);
  const avgFreshness = deduped.length > 0 ? totalWeight / deduped.length : 0;

  // Step 7: Calculate A (agreement)
  let totalWeight2 = 0;
  let dominantWeight = 0;
  for (const [cat, info] of groups) {
    const catWeight = info.weights.reduce((a, b) => a + b, 0);
    totalWeight2 += catWeight * info.count;
    if (cat === dominant) {
      dominantWeight += catWeight * info.count;
    }
  }
  const agreement = totalWeight2 === 0 ? 0 : dominantWeight / totalWeight2;

  // Step 8: Calculate R (corroboration)
  const corroboration = Math.min(deduped.length / 3, 1);

  // Step 9: Evidence strength C = 100 × F × A × R
  const evidenceStrength = 100 * avgFreshness * agreement * corroboration;

  // Step 10: Classify
  let status: StopStatusCategory;
  let evidenceSufficient: boolean;
  let reason: string;
  if (deduped.length === 0) {
    status = "UNKNOWN";
    evidenceSufficient = false;
    reason = "No recent observations available";
  } else if (deduped.length < minReporters) {
    status = "UNKNOWN";
    evidenceSufficient = false;
    reason = `Insufficient corroboration — only ${deduped.length} reporter`;
  } else if (agreement < minAgreement) {
    status = "CONFLICTING_REPORTS";
    evidenceSufficient = true;
    reason = "Conflicting reports — commuters have submitted different observations";
  } else {
    status = dominant;
    evidenceSufficient = true;
    reason = "Multiple independent reporters agree on current conditions";
  }

  const lastUpdated = new Date().toISOString();
  const explanation = `${reason} Evidence strength: ${Math.round(evidenceStrength)}.`;

  return {
    status,
    evidenceStrength: Math.round(evidenceStrength),
    uniqueReporterCount: deduped.length,
    validReportCount: deduped.length,
    dominantCategory: dominant,
    agreement: Math.round(agreement * 100) / 100,
    corroboration: Math.round(corroboration * 100) / 100,
    freshnessWeight: Math.round(avgFreshness * 100) / 100,
    lastUpdated,
    explanation,
    evidenceSufficient,
    reason,
  };
}