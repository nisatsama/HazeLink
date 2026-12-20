/**
 * HazeLink — Uncertainty-Aware Transport Status Engine
 *
 * The core differentiator of HazeLink. A deterministic domain service that
 * evaluates community-submitted observations and calculates an evidence-supported
 * transportation status for individual stops.
 *
 * Key principles:
 * - Never pretends to know what it cannot establish from evidence
 * - Observation freshness expires after 10 minutes (configurable)
 * - One reporter = one vote (duplicate submissions don't artificially boost corroboration)
 * - Contradictory observations surface as CONFLICTING_REPORTS
 * - Insufficient evidence → explicitly display UNKNOWN
 * - Evidence strength score is explicitly NOT a probability
 * - All calculations are deterministic and testable
 *
 * Engine design:
 * - Accepts a list of observations and a reference timestamp
 * - Filters observations by freshness window (age < freshnessWindowSeconds)
 * - Deduplicates by reporterId, keeping only the latest valid observation per reporter
 * - Groups reports by status category
 * - Calculates freshness weight (exponential decay): exp(-age / tau)
 * - Calculates agreement between dominant category and all reports
 * - Calculates corroboration factor from unique reporter count
 * - Computes evidence strength: C = 100 × F × A × R
 * - Applies conservative classification rules
 */

// Type imports defined inline to avoid external dependencies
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

interface StatusEngineConfig {
  freshnessWindowSeconds: number;
  tauSeconds: number;
  minReporters: number;
  minAgreement: number;
}

/** Default configuration */
const DEFAULT_CONFIG: StatusEngineConfig = {
  freshnessWindowSeconds: 600,
  tauSeconds: 600,
  minReporters: 2,
  minAgreement: 0.67,
};

/** Calculate freshness weight for an observation */
function calculateFreshnessWeight(
  receivedAt: string,
  referenceTime?: Date,
  config?: StatusEngineConfig
): number {
  const cfg = config || DEFAULT_CONFIG;
  const now = referenceTime || new Date();
  const received = new Date(receivedAt);

  if (isNaN(received.getTime())) return 0;
  if (received > now) return 1; // Future observation

  const ageSeconds = (now.getTime() - received.getTime()) / 1000;
  if (ageSeconds > cfg.freshnessWindowSeconds) return 0;

  return Math.exp(-ageSeconds / cfg.tauSeconds);
}

/** Map event type to status category */
function mapEventToStatus(eventType: EventType): StopStatusCategory {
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
}

/** Deduplicate observations by reporter, keeping latest valid per reporter */
function deduplicateByReporter(
  observations: ObservationRecord[],
  referenceTime?: Date,
  config?: StatusEngineConfig
): ObservationRecord[] {
  const reporterMap = new Map<string, ObservationRecord>();
  const now = referenceTime || new Date();

  for (const obs of observations) {
    const freshness = calculateFreshnessWeight(obs.receivedAt, now, config);
    if (freshness === 0) continue;

    const existing = reporterMap.get(obs.reporterId);
    if (!existing || new Date(obs.receivedAt).getTime() > new Date(existing.receivedAt).getTime()) {
      reporterMap.set(obs.reporterId, obs);
    }
  }

  return Array.from(reporterMap.values());
}

/** Group deduplicated observations by status category */
function groupByStatus(
  observations: ObservationRecord[],
  referenceTime?: Date,
  config?: StatusEngineConfig
): Map<StopStatusCategory, { count: number; weights: number[] }> {
  const groups = new Map<StopStatusCategory, { count: number; weights: number[] }>();

  for (const obs of observations) {
    const category = mapEventToStatus(obs.eventType);
    const weight = calculateFreshnessWeight(obs.receivedAt, referenceTime, config);
    const existing = groups.get(category);

    if (existing) {
      groups.set(category, {
        count: existing.count + 1,
        weights: [...existing.weights, weight],
      });
    } else {
      groups.set(category, {
        count: 1,
        weights: [weight],
      });
    }
  }

  return groups;
}

/** Determine dominant status category */
function determineDominantCategory(
  groups: Map<StopStatusCategory, { count: number; weights: number[] }>
): StopStatusCategory | null {
  let dominant: StopStatusCategory | null = null;
  let maxCount = 0;

  for (const [category, info] of groups) {
    if (info.count > maxCount) {
      maxCount = info.count;
      dominant = category;
    }
  }

  return dominant;
}

/** Calculate agreement between dominant category and all reports */
function calculateAgreement(
  groups: Map<StopStatusCategory, { count: number; weights: number[] }>,
  dominant: StopStatusCategory
): number {
  let totalReportWeight = 0;
  let dominantWeight = 0;

  for (const [category, info] of groups) {
    const catWeight = info.weights.reduce((a, b) => a + b, 0);
    totalReportWeight += catWeight * info.count;

    if (category === dominant) {
      dominantWeight += catWeight * info.count;
    }
  }

  if (totalReportWeight === 0) return 0;
  return dominantWeight / totalReportWeight;
}

/** Calculate corroboration factor */
function calculateCorroboration(uniqueReporterCount: number): number {
  return Math.min(uniqueReporterCount / 3, 1);
}

/** Calculate evidence strength */
function calculateEvidenceStrength(
  freshnessWeight: number,
  agreement: number,
  corroboration: number
): number {
  return 100 * freshnessWeight * agreement * corroboration;
}

/** Classify status using conservative rules */
function classifyStatus(
  uniqueReporterCount: number,
  agreement: number,
  minReporters: number,
  minAgreement: number
): { status: StopStatusCategory; sufficient: boolean; reason: string } {
  if (uniqueReporterCount === 0) {
    return { status: "UNKNOWN", sufficient: false, reason: "No recent observations are available" };
  }
  if (uniqueReporterCount < minReporters) {
    return {
      status: "UNKNOWN",
      sufficient: false,
      reason: `Insufficient corroboration — only ${uniqueReporterCount} independent reporter${
        uniqueReporterCount === 1 ? "" : "s"
      }`,
    };
  }
  if (agreement < minAgreement) {
    return {
      status: "CONFLICTING_REPORTS",
      sufficient: true,
      reason: "Conflicting reports — commuters have submitted different observations",
    };
  }
  // Sufficient reporters and agreement — return dominant status
  return {
    status: "ACTIVE", // placeholder — actual status set by caller
    sufficient: true,
    reason: "Multiple independent reporters agree on current conditions",
  };
}

/** Generate human-readable explanation */
function generateExplanation(
  status: StopStatusCategory,
  uniqueReporterCount: number,
  validReportCount: number,
  evidenceStrength: number
): string {
  const scoreText = `Evidence strength: ${Math.round(evidenceStrength)}.`;
  switch (status) {
    case "ACTIVE":
      return `Recently active — ${uniqueReporterCount === 1 ? "one reporter" : `${uniqueReporterCount} independent reporters`} reported vehicles recently. ${scoreText}`;
    case "LIMITED_CAPACITY":
      return `Limited capacity — recent reports indicate that passing vehicles are frequently full. ${scoreText}`;
    case "FOG_DELAY":
      return `Fog delay — multiple commuters report fog-related delays. ${scoreText}`;
    case "POSSIBLY_DISRUPTED":
      return `Possibly disrupted — multiple commuters report interrupted service. ${scoreText}`;
    case "CONFLICTING_REPORTS":
      return `Conflicting reports — ${validReportCount} observations from the community disagree with each other. ${scoreText}`;
    case "UNKNOWN":
      if (uniqueReporterCount === 0) {
        return "Unknown — there is insufficient recent evidence to determine current service conditions.";
      }
      if (uniqueReporterCount === 1) {
        return `Unknown — there is only one report, which is insufficient for corroboration. ${scoreText}`;
      }
      return `Unknown — there is insufficient agreement between ${uniqueReporterCount} reports to determine current service conditions. ${scoreText}`;
    default:
      return "Unknown — status could not be determined.";
  }
}

/** Main status engine processing function */
export interface StatusResult {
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
}

/** Process observations and calculate transport status (synchronous, pure computation) */
export function process(
  observations: ObservationRecord[],
  referenceTime?: Date,
  config?: Partial<StatusEngineConfig>
): StatusResult {
  const engineConfig: StatusEngineConfig = {
    ...DEFAULT_CONFIG,
    ...config,
  };
  const now = referenceTime || new Date();

  // Step 1 & 2: Filter stale observations and deduplicate by reporter (keeping latest valid)
  const deduplicated = deduplicateByReporter(observations, now, engineConfig);

  // Step 3: Group by status category
  const groups = groupByStatus(deduplicated, now, engineConfig);

  // Step 4: Determine dominant category
  const dominant = determineDominantCategory(groups) || "UNKNOWN";

  // Step 5: Calculate F (average freshness weight)
  const totalWeight = deduplicated.reduce(
    (sum, obs) => sum + calculateFreshnessWeight(obs.receivedAt, now, engineConfig),
    0
  );
  const averageFreshnessWeight = deduplicated.length > 0 ? totalWeight / deduplicated.length : 0;

  // Step 6: Calculate A (agreement)
  const agreement = calculateAgreement(groups, dominant as StopStatusCategory);

  // Step 7: Calculate R (corroboration)
  const uniqueReporterCount = deduplicated.length;
  const corroboration = calculateCorroboration(uniqueReporterCount);

  // Step 8: Calculate evidence strength C = 100 × F × A × R
  const calculatedEvidenceStrength = calculateEvidenceStrength(averageFreshnessWeight, agreement, corroboration);

  // Step 9: Classify status using conservative rules
  // Future-dated observations must not establish operational status
  const nonFutureCount = deduplicated.filter((obs) => new Date(obs.receivedAt) <= now).length;
  let classifiedStatus: StopStatusCategory;
  let evidenceSufficient: boolean;
  let reason: string;

  if (uniqueReporterCount >= engineConfig.minReporters && nonFutureCount < engineConfig.minReporters) {
    classifiedStatus = "UNKNOWN";
    evidenceSufficient = false;
    reason = "Future-dated observations cannot establish current status";
  } else {
    const classification = classifyStatus(
      uniqueReporterCount,
      agreement,
      engineConfig.minReporters,
      engineConfig.minAgreement
    );
    evidenceSufficient = classification.sufficient;
    classifiedStatus =
      classification.sufficient && classification.status !== "CONFLICTING_REPORTS"
        ? (dominant as StopStatusCategory)
        : classification.status;
    reason =
      classifiedStatus === "ACTIVE"
        ? "Recently active — multiple independent reporters agree on current conditions"
        : classification.reason;
  }

  const dominantCategory: StopStatusCategory =
    classifiedStatus === "CONFLICTING_REPORTS"
      ? "CONFLICTING_REPORTS"
      : (dominant as StopStatusCategory);

  // Step 10: Generate explanation
  const lastUpdated = new Date().toISOString();
  const explanation = generateExplanation(
    classifiedStatus,
    uniqueReporterCount,
    deduplicated.length,
    calculatedEvidenceStrength
  );

  return {
    status: classifiedStatus,
    evidenceStrength: Math.round(calculatedEvidenceStrength),
    uniqueReporterCount,
    validReportCount: deduplicated.length,
    dominantCategory,
    agreement: Math.round(agreement * 100) / 100,
    corroboration: Math.round(corroboration * 100) / 100,
    freshnessWeight: Math.round(averageFreshnessWeight * 100) / 100,
    lastUpdated,
    explanation,
    evidenceSufficient,
    reason,
  };
}

/** Export the status engine as a namespaced object (used by tests and handlers) */
export const statusEngine = {
  process,
  DEFAULT_CONFIG,
  calculateFreshnessWeight,
  deduplicateByReporter,
  groupByStatus,
  groupByStatusCategory: groupByStatus,
  determineDominantCategory,
  calculateAgreement,
  calculateCorroboration,
  calculateEvidenceStrength,
  classifyStatus,
  generateExplanation,
  mapEventToStatus,
};

export type {
  StatusEngineConfig,
  ObservationRecord,
  StopStatusCategory,
  EventType,
};

// Export internal helpers so tests can access them (e.g., statusEngine['calculateFreshnessWeight'])
export {
  calculateFreshnessWeight,
  mapEventToStatus,
  deduplicateByReporter,
  groupByStatus,
  determineDominantCategory,
  calculateAgreement,
  calculateCorroboration,
  calculateEvidenceStrength,
  classifyStatus,
  generateExplanation,
};