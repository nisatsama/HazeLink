import { z } from "zod";

/** Observation event types — match the domain type definition */
export const VEHICLE_SEEN = "VEHICLE_SEEN";
export const VEHICLE_FULL = "VEHICLE_FULL";
export const FOG_DELAY = "FOG_DELAY";
export const SERVICE_PAUSED = "SERVICE_PAUSED";
export const SERVICE_RESUMED = "SERVICE_RESUMED";

/** All valid event types */
export type ValidEventType =
  | typeof VEHICLE_SEEN
  | typeof VEHICLE_FULL
  | typeof FOG_DELAY
  | typeof SERVICE_PAUSED
  | typeof SERVICE_RESUMED;

/**
 * DTO for an observation submission request.
 *
 * Every report must have:
 *   - routeId
 *   - stopId
 *   - eventType (must be one of the five supported types)
 *   - reporterId (pseudonymous, assigned by frontend)
 * - The backend assigns the authoritative receivedAt timestamp.
 *
 * Zod schema enforces valid event types and non-empty IDs.
 */
export const ObservationSubmissionSchema = z.object({
  routeId: z.string().min(1, "routeId is required"),
  stopId: z.string().min(1, "stopId is required"),
  eventType: z.enum(
    [VEHICLE_SEEN, VEHICLE_FULL, FOG_DELAY, SERVICE_PAUSED, SERVICE_RESUMED],
    { message: "Invalid observation event type" }
  ),
  reporterId: z.string().min(1, "reporterId is required"),
  receivedAt: z
    .string()
    .optional()
    .transform((val) => (val ? new Date(val) : new Date()))
    .refine(
      (date) => !isNaN(date.getTime()),
      "receivedAt must be a valid ISO date string"
    ),
});

/** Output DTO — what gets persisted to DynamoDB / SQS */
export type ObservationSubmission = z.infer<typeof ObservationSubmissionSchema>;

/** Validation function */
export const observationSubmissionValidator = (data: unknown): ObservationSubmission => {
  const result = ObservationSubmissionSchema.safeParse(data);
  if (!result.success) {
    const errors = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", ");
    throw new Error(`Invalid observation: ${errors}`);
  }
  return result.data;
};

/**
 * Incoming API payload from the frontend.
 *
 * The frontend sends the five supported observation types. The backend
 * validates and assigns receivedAt.
 */
export type ObservationApiPayload = {
  routeId: string;
  stopId: string;
  eventType: ValidEventType;
  /** Pseudonymous browser-generated reporter ID */
  reporterId: string;
};

/** Check if a payload has all required fields populated */
export function hasRequiredFields(payload: unknown): boolean {
  const obj = payload as Record<string, unknown>;
  return !!(obj.routeId && obj.stopId && obj.eventType && obj.reporterId);
}

/** Validation error details for display */
export interface ValidationErrorDetails {
  routeId?: string;
  stopId?: string;
  eventType?: string;
  reporterId?: string;
  receivedAt?: string;
}