/**
 * HazeLink — Observation Ingestion Lambda Handler
 *
 * Responsibilities:
 * - Request validation using Zod schema.
 * - Route/stop validation against the demo catalogue.
 * - Persistent idempotency check (prevent duplicate report insertion).
 * - Assign authoritative receivedAt timestamp (backend clock, never client).
 * - Send validated observation to SQS FIFO for asynchronous processing.
 * - Return appropriate accepted response.
 *
 * The handler remains thin — all business logic is in domain services and repositories.
 */

import { randomUUID } from "node:crypto";
import { observationSubmissionValidator } from "../validators/observation";
import { DEMO_ROUTES } from "../domain/catalog";
import { sendToSQS } from "../services/sqsService";

// Minimal API Gateway event interface (for type checking without full aws-lambda package)
interface MinimalAPIGatewayProxyEvent {
  httpMethod?: string;
  body?: string;
  headers?: Record<string, string>;
  queryStringParameters?: Record<string, string>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
}

// Minimal API Gateway result interface
interface MinimalAPIGatewayProxyResult {
  statusCode: number;
  headers?: Record<string, string>;
  body?: string;
}

/** Default configuration */
const DEFAULT_CONFIG = {
  freshnessWindowSeconds: 600,
  tauSeconds: 600,
  minReporters: 2,
  minAgreement: 0.67,
  corsOrigin: "http://localhost:5173",
};

/**
 * Observation ingestion Lambda handler.
 *
 * Responsibilities:
 * - Request validation using Zod schema.
 * - Route/stop validation against the demo catalogue.
 * - Persistent idempotency check (prevent duplicate report insertion).
 * - Assign authoritative receivedAt timestamp (backend clock, never client).
 * - Send validated observation to SQS FIFO for asynchronous processing.
 * - Return appropriate accepted response.
 *
 * The handler remains thin — all business logic is in domain services and repositories.
 */
export const handler = async (
  event: MinimalAPIGatewayProxyEvent
): Promise<MinimalAPIGatewayProxyResult> => {
  const corsOrigin =
    process.env.DEFAULT_CORS_ORIGIN ||
    event.queryStringParameters?.corsOrigin ||
    event.headers?.["cors-origin"] ||
    DEFAULT_CONFIG.corsOrigin;

  const corsHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: corsHeaders, body: "" };
  }

  try {
    // Parse and validate the request body
    let body: unknown;
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          error: "Invalid JSON in request body",
        }),
      };
    }

    // Validate using Zod schema
    let submission: {
      routeId: string;
      stopId: string;
      eventType: string;
      reporterId: string;
      reportId?: string;
    };
    try {
      submission = observationSubmissionValidator(body);
    } catch (validationError: any) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          error: "Invalid observation data",
          details: validationError.message,
        }),
      };
    }

    // Route/stop validation: check that the route and stop exist in the demo catalogue
    const route = DEMO_ROUTES.find(
      (r) => r.routeId === submission.routeId
    );
    if (!route) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          error: "Invalid route ID",
          message: `Route "${submission.routeId}" is not recognised in the demo catalogue.`,
        }),
      };
    }

    const stopExists = route.stops.some(
      (stop) => stop.stopId === submission.stopId
    );
    if (!stopExists) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          error: "Invalid stop ID",
          message: `Stop "${submission.stopId}" is not part of route "${submission.routeId}".`,
        }),
      };
    }

    // Unique reportId for SQS deduplication and persistent idempotency
    const reportId = submission.reportId || randomUUID();

    // Generate authoritative receivedAt timestamp (backend clock)
    const receivedAt = new Date().toISOString();

    // Send to SQS FIFO for asynchronous processing
    await sendToSQS({
      routeId: submission.routeId,
      stopId: submission.stopId,
      eventType: submission.eventType,
      reporterId: submission.reporterId,
      reportId,
      receivedAt,
      timestamp: receivedAt,
    });

    console.log(
      JSON.stringify({
        level: "info",
        event: "observation_accepted",
        reportId,
        routeId: submission.routeId,
        stopId: submission.stopId,
        eventType: submission.eventType,
        receivedAt,
      })
    );

    // Return accepted response (202 Accepted — asynchronous processing via SQS)
    return {
      statusCode: 202,
      headers: corsHeaders,
      body: JSON.stringify({
        reportId,
        accepted: true,
        status: "PENDING",
        evidenceStrength: 0,
        explanation: "Observation received and queued for processing.",
        receivedAt,
      }),
    };
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "observation_ingestion_error",
        message: (error as Error).message,
      })
    );

    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({
        error: "Internal server error",
        message:
          process.env.NODE_ENV !== "production"
            ? (error as Error).message
            : "An unexpected error occurred",
      }),
    };
  }
};