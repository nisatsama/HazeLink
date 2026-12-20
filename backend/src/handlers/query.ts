/**
 * HazeLink — Read/Query API Lambda Handler
 *
 * Serves read endpoints behind API Gateway:
 * - GET /health
 * - GET /routes
 * - GET /routes/{routeId}/stops
 * - GET /stops/{stopId}/status
 * - GET /stops/{stopId}/reports
 */
import { DEMO_ROUTES } from "../domain/catalog";
import { repository } from "../repositories/dynamoRepository";

interface MinimalAPIGatewayProxyEvent {
  httpMethod?: string;
  path?: string;
  resource?: string;
  pathParameters?: Record<string, string> | null;
  headers?: Record<string, string>;
  queryStringParameters?: Record<string, string>;
}

interface MinimalAPIGatewayProxyResult {
  statusCode: number;
  headers?: Record<string, string>;
  body?: string;
}

export const handler = async (
  event: MinimalAPIGatewayProxyEvent
): Promise<MinimalAPIGatewayProxyResult> => {
  const corsOrigin =
    process.env.DEFAULT_CORS_ORIGIN ||
    event.queryStringParameters?.corsOrigin ||
    event.headers?.["cors-origin"] ||
    "http://localhost:5173";

  const corsHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: corsHeaders, body: "" };
  }

  const path = event.path || event.resource || "";

  try {
    if (path === "/health" || path.endsWith("/health")) {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({
          status: "ok",
          timestamp: new Date().toISOString(),
          service: "hazelink-backend",
        }),
      };
    }

    if (path === "/routes" || path.endsWith("/routes")) {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({ routes: DEMO_ROUTES }),
      };
    }

    if (path.includes("/routes/") && path.endsWith("/stops")) {
      const routeId = event.pathParameters?.routeId;
      const route = DEMO_ROUTES.find((r) => r.routeId === routeId);
      if (!route) {
        return {
          statusCode: 404,
          headers: corsHeaders,
          body: JSON.stringify({ error: `Route "${routeId}" not found` }),
        };
      }
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({ routeId: route.routeId, stops: route.stops }),
      };
    }

    if (path.includes("/stops/") && path.endsWith("/status")) {
      const stopId = event.pathParameters?.stopId;
      if (!stopId) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: "stopId is required" }),
        };
      }

      const [storedStatus, recentObs] = await Promise.all([
        repository.getStopStatus(stopId),
        repository.getRecentObservations(stopId, 20),
      ]);

      const recentObservations = recentObs.map((obs) => ({
        reportId: obs.reportId,
        eventType: obs.eventType,
        reporterId: obs.reporterId,
        receivedAt: obs.receivedAt,
        isDemonstrationData: true,
      }));

      if (!storedStatus) {
        return {
          statusCode: 200,
          headers: corsHeaders,
          body: JSON.stringify({
            stopId,
            status: "UNKNOWN",
            evidenceStrength: 0,
            contributorCount: 0,
            latestObservationAt: "",
            explanation: "No recent observations available",
            recentObservations,
          }),
        };
      }

      const uniqueReporters = new Set(recentObs.map((o) => o.reporterId)).size;

      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({
          stopId,
          status: storedStatus.status,
          evidenceStrength: storedStatus.evidenceStrength,
          contributorCount: uniqueReporters,
          latestObservationAt: storedStatus.latestObservationAt,
          explanation: storedStatus.explanation,
          recentObservations,
        }),
      };
    }

    if (path.includes("/stops/") && path.endsWith("/reports")) {
      const stopId = event.pathParameters?.stopId;
      if (!stopId) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: "stopId is required" }),
        };
      }

      const recentObs = await repository.getRecentObservations(stopId, 20);
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({
          stopId,
          reports: recentObs.map((obs) => ({
            reportId: obs.reportId,
            eventType: obs.eventType,
            reporterId: obs.reporterId,
            receivedAt: obs.receivedAt,
            isDemonstrationData: true,
          })),
        }),
      };
    }

    return {
      statusCode: 404,
      headers: corsHeaders,
      body: JSON.stringify({ error: "Not found" }),
    };
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "query_handler_error",
        path,
        message: (error as Error).message,
      })
    );
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: "Internal server error" }),
    };
  }
};
