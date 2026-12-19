/**
 * HazeLink — Transport Route Catalogue
 *
 * Illustrative demo data for one route with three stops.
 * These are example names, not verified real transportation services.
 */

// --- Observation event types ---

/** Observation event type submitted by a commuter */
export type ObservationEventType =
  | "VEHICLE_SEEN"
  | "VEHICLE_FULL"
  | "FOG_DELAY"
  | "SERVICE_PAUSED"
  | "SERVICE_RESUMED";

/**
 * Human-readable labels for observation event types.
 * Used in UI display and API responses.
 */
export const EVENT_TYPE_LABELS: Record<string, string> = {
  VEHICLE_SEEN: "Vehicle seen",
  VEHICLE_FULL: "Vehicle full",
  FOG_DELAY: "Fog delay",
  SERVICE_PAUSED: "Service paused",
  SERVICE_RESUMED: "Service resumed",
};

/** Returns true if the value is a valid ObservationEventType */
export function isValidEventType(value: string): value is ObservationEventType {
  const knownTypes: ObservationEventType[] = [
    "VEHICLE_SEEN",
    "VEHICLE_FULL",
    "FOG_DELAY",
    "SERVICE_PAUSED",
    "SERVICE_RESUMED",
  ];
  return knownTypes.includes(value as ObservationEventType);
}

/** Set of all valid event types, for runtime checks */
export const EVENT_TYPE_SET: Set<string> = new Set([
  "VEHICLE_SEEN",
  "VEHICLE_FULL",
  "FOG_DELAY",
  "SERVICE_PAUSED",
  "SERVICE_RESUMED",
]);

/** Number of valid event types */
export const EVENT_TYPE_COUNT = 5;

// --- Status categories ---

/** Calculated status category for a stop */
export type StopStatusCategory =
  | "ACTIVE"
  | "LIMITED_CAPACITY"
  | "FOG_DELAY"
  | "POSSIBLY_DISRUPTED"
  | "UNKNOWN"
  | "CONFLICTING_REPORTS";

/**
 * Human-readable descriptions for each status category.
 * Used in UI display and API responses.
 */
export const STATUS_CATEGORY_LABELS: Record<string, string> = {
  ACTIVE: "Recently active — multiple independent commuters reported vehicles recently.",
  LIMITED_CAPACITY: "Limited capacity — recent reports indicate that passing vehicles are frequently full.",
  FOG_DELAY: "Fog delay — multiple commuters report fog-related delays.",
  POSSIBLY_DISRUPTED: "Possibly disrupted — multiple commuters report interrupted service.",
  UNKNOWN: "Unknown — there is insufficient recent evidence to determine current service conditions.",
  CONFLICTING_REPORTS: "Conflicting reports — commuters have submitted different observations.",
};

/** Returns true if the value is a valid StopStatusCategory */
export function isValidStatusCategory(value: string): value is StopStatusCategory {
  const knownCategories: StopStatusCategory[] = [
    "ACTIVE",
    "LIMITED_CAPACITY",
    "FOG_DELAY",
    "POSSIBLY_DISRUPTED",
    "UNKNOWN",
    "CONFLICTING_REPORTS",
  ];
  return knownCategories.includes(value as StopStatusCategory);
}

/** Set of all valid status categories, for runtime checks */
export const STATUS_CATEGORY_SET: Set<string> = new Set([
  "ACTIVE",
  "LIMITED_CAPACITY",
  "FOG_DELAY",
  "POSSIBLY_DISRUPTED",
  "UNKNOWN",
  "CONFLICTING_REPORTS",
]);

/** Number of valid status categories */
export const STATUS_CATEGORY_COUNT = 6;

// --- Route data ---

export interface Stop {
  stopId: string;
  name: string;
  /** Parent route identifier */
  routeId: string;
  /** Latitude (optional, for future UI) */
  latitude?: number;
  /** Longitude (optional, for future UI) */
  longitude?: number;
}

export interface Route {
  routeId: string;
  name: string;
  /** Human-readable description */
  description: string;
  stops: Stop[];
}

/**
 * Illustrative route: Railway Station to College Gate
 *
 * Stops:
 *   - Railway Station Stand
 *   - Market Crossing
 *   - College Gate
 *
 * These are example locations for the hackathon MVP.
 */
export const DEMO_ROUTE: Route = {
  routeId: "railway-to-college",
  name: "Railway Station to College Gate",
  description:
    "Illustrative route connecting Railway Station to College Gate via three stops.",
  stops: [
    {
      stopId: "railway-station-stand",
      name: "Railway Station Stand",
      routeId: "railway-to-college",
    },
    {
      stopId: "market-crossing",
      name: "Market Crossing",
      routeId: "railway-to-college",
    },
    {
      stopId: "college-gate",
      name: "College Gate",
      routeId: "railway-to-college",
    },
  ],
};

/**
 * All illustrative routes (MVP has one, but the interface supports multiple).
 */
export const DEMO_ROUTES: Route[] = [DEMO_ROUTE];

// --- Type guards ---

/** Check if a string is a non-empty stop ID */
export function isValidStopId(stopId: string): stopId is Stop["stopId"] {
  return stopId.length > 0;
}

/** Check if a string is a non-empty route ID */
export function isValidRouteId(routeId: string): routeId is Route["routeId"] {
  return routeId.length > 0;
}
