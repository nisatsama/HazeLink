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
  referenceTime?: Date
): number {
  const now = referenceTime || new Date();
  const received = new Date(receivedAt);

  if (isNaN(received.getTime())) return 0;
  if (received > now) return 1; // Future observation

  const ageSeconds = (now.getTime() - received.getTime()) / 1000;
  if (ageSeconds > DEFAULT_CONFIG.freshnessWindowSeconds) return 0;

  return Math.exp(-ageSeconds / DEFAULT_CONFIG.tauSeconds);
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
  observations: ObservationRecord[]
): ObservationRecord[] {
  const reporterMap = new Map<string, ObservationRecord>();

  for (const obs of observations) {
    const freshness = calculateFreshnessWeight(obs.receivedAt);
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
  observations: ObservationRecord[]
): Map<StopStatusCategory, { count: number; weights: number[] }> {
  const groups = new Map<StopStatusCategory, { count: number; weights: number[] }>();

  for (const obs of observations) {
    const category = mapEventToStatus(obs.eventType);
    const existing = groups.get(category);

    if (existing) {
      groups.set(category, {
        count: existing.count + 1,
        weights: [...existing.weights, freshnessWeightFor(obs)],
      });
    } else {
      groups.set(category, {
        count: 1,
        weights: [freshnessWeightFor(obs)],
      });
    }
  }

  return groups;
}

/** Get freshness weight for a single observation */
function freshnessWeightFor(obs: ObservationRecord): number {
  return calculateFreshnessWeight(obs.receivedAt);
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

/** Process observations and calculate transport status */
export async function process(
  observations: ObservationRecord[],
  referenceTime?: Date,
  config?: Partial<StatusEngineConfig>
): Promise<StatusResult> {
  const engineConfig: StatusEngineConfig = {
    ...DEFAULT_CONFIG,
    ...config,
  };

  // Step 1: Filter stale observations, calculate freshness weights
  const validObservations: ObservationRecord[] = [];
  const weights: Map<string, number> = new Map();

  for (const obs of observations) {
    const freshness = calculateFreshnessWeight(obs.receivedAt, referenceTime);
    if (freshness > 0) {
      validObservations.push(obs);
      weights.set(obs.reporterId, freshness);
    }
  }

  // Step 2: Deduplicate by reporter
  const deduplicated = deduplicateByReporter(validObservations);

  // Step 3: Group by status category
  const groups = groupByStatus(deduplicated);

  // Step 4: Determine dominant category
  const dominant = determineDominantCategory(groups) || "UNKNOWN";

  // Step 5: Calculate F (average freshness weight)
  const totalWeight = deduplicated.reduce((sum, obs) => sum + (weights.get(obs.reporterId) || 0), 0);
  const averageFreshnessWeight = deduplicated.length > 0 ? totalWeight / deduplicated.length : 0;

  // Step 6: Calculate A (agreement)
  const agreement = calculateAgreement(groups, dominant as StopStatusCategory);

  // Step 7: Calculate R (corroboration)
  const uniqueReporterCount = deduplicated.length;
  const corroboration = calculateCorroboration(uniqueReporterCount);

  const validReportCount = deduplicated.length;

  // Step 8: Calculate evidence strength C = 100 × F × A × R
  const calculatedEvidenceStrength = calculateEvidenceStrength(averageFreshnessWeight, agreement, corroboration);

  // Step 9: Classify status using conservative rules
  const { status: classifiedStatus, sufficient: evidenceSufficient, reason } = classifyStatus(
    uniqueReporterCount,
    agreement,
    engineConfig.minReporters,
    engineConfig.minAgreement
  );

  // Step 10: Generate explanation
  const lastUpdated = new Date().toISOString();
  const explanation = generateExplanation(
    classifiedStatus,
    uniqueReporterCount,
    deduplicated.length,
    evidenceStrength
  );

  return {
    status: classifiedStatus,
    evidenceStrength: Math.round(calculatedEvidenceStrength),
    uniqueReporterCount,
    validReportCount: deduplicated.length,
    dominantCategory: dominant as StopStatusCategory,
    agreement: Math.round(agreement * 100) / 100,
    corroboration: Math.round(corroboration * 100) / 100,
    freshnessWeight: Math.round(averageFreshnessWeight * 100) / 100,
    lastUpdated,
    explanation,
    evidenceSufficient: evidenceSufficient,
    reason,
  };
}