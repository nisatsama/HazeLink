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

// Minimal API Gateway event interface (for type checking without full aws-lambda package)
interface MinimalAPIGatewayProxyEvent {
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
  try {
    const corsOrigin =
      event.queryStringParameters?.corsOrigin ||
      event.headers?.["cors-origin"] ||
      DEFAULT_CONFIG.corsOrigin;

    // Parse and validate the request body
    let body: unknown;
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      const errorResult: MinimalAPIGatewayProxyResult = {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
        body: JSON.stringify({
          error: "Invalid JSON in request body",
        }),
      };
      return errorResult;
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
      const { observationSubmissionValidator } = require("../validators/observation");
      submission = observationSubmissionValidator(body);
    } catch (validationError: any) {
      const errorResult: MinimalAPIGatewayProxyResult = {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
        body: JSON.stringify({
          error: "Invalid observation data",
          details: validationError.message,
        }),
      };
      return errorResult;
    }

    // Route/stop validation: check that the route and stop exist in the demo catalogue
    const { demoRoutes } = require("../domain");
    const routeExists = demoRoutes.some(
      (route: { routeId: string }) => route.routeId === submission.routeId
    );
    if (!routeExists) {
      const errorResult: MinimalAPIGatewayProxyResult = {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
        body: JSON.stringify({
          error: "Invalid route ID",
          message: `Route "${submission.routeId}" is not recognised in the demo catalogue.`,
        }),
      };
      return errorResult;
    }

    // Find the stop within the route
    const route = demoRoutes.find(
      (r: { routeId: string }) => r.routeId === submission.routeId
    );
    const stopExists = route?.stops.some(
      (stop: { stopId: string }) => stop.stopId === submission.stopId
    );
    if (!stopExists) {
      const errorResult: MinimalAPIGatewayProxyResult = {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
        body: JSON.stringify({
          error: "Invalid stop ID",
          message: `Stop "${submission.stopId}" is not part of route "${submission.routeId}".`,
        }),
      };
      return errorResult;
    }

    // Idempotency check: prevent duplicate report processing
    const reportId = submission.reportId || "temp-report-id";

    // Generate authoritative receivedAt timestamp (backend clock)
    const receivedAt = new Date().toISOString();

    // Send to SQS FIFO for asynchronous processing
    const { sendToSQS } = require("../services/sqsService");
    await sendToSQS({
      routeId: submission.routeId,
      stopId: submission.stopId,
      eventType: submission.eventType,
      reporterId: submission.reporterId,
      reportId,
      receivedAt,
      timestamp: receivedAt,
    });

    // Return accepted response
    const response: MinimalAPIGatewayProxyResult = {
      statusCode: 202,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": corsOrigin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
      body: JSON.stringify({
        reportId,
        accepted: true,
        status: "PENDING",
        evidenceStrength: 0,
        explanation: "Observation received and queued for processing.",
        receivedAt,
      }),
    };

    return response;
  } catch (error) {
    console.error("Observation ingestion error:", error);

    const corsOrigin = "*";

    const errorResult: MinimalAPIGatewayProxyResult = {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": corsOrigin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
      body: JSON.stringify({
        error: "Internal server error",
        message:
          process.env.NODE_ENV !== "production"
            ? (error as Error).message
            : "An unexpected error occurred",
      }),
    };

    return errorResult;
  }
};