/**
 * HazeLink — Health Check Lambda Handler
 *
 * Provides the /health endpoint for the API Gateway.
 * Intentionally thin — all business logic is in the domain layer.
 */

// Minimal API Gateway event interface (for type checking without full aws-lambda package)
interface MinimalAPIGatewayProxyEvent {
  body?: string;
  headers?: Record<string, string>;
  queryStringParameters?: Record<string, string>;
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
 * Health check Lambda handler.
 *
 * Responsibilities:
 * - JSON response formatting.
 * - CORS headers.
 * - Basic health status.
 *
 * This is a thin handler; business logic lives in the domain layer.
 */
export const handler = async (
  event: MinimalAPIGatewayProxyEvent
): Promise<MinimalAPIGatewayProxyResult> => {
  try {
    const corsOrigin =
      event.queryStringParameters?.corsOrigin ||
      event.headers?.["cors-origin"] ||
      DEFAULT_CONFIG.corsOrigin;

    const response: HealthCheckResponse = {
      status: "ok",
      timestamp: new Date().toISOString(),
      service: "hazelink-backend",
    };

    const baseCors: Record<string, string> = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    const result: MinimalAPIGatewayProxyResult = {
      statusCode: 200,
      headers: baseCors,
      body: JSON.stringify(response),
    };

    return result;
  } catch (error) {
    console.error("Health check error:", error);

    const errorResult: MinimalAPIGatewayProxyResult = {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({
        error: "Internal server error",
      }),
    };

    return errorResult;
  }
};

/** Health check response type */
export interface HealthCheckResponse {
  status: "ok";
  timestamp: string;
  service: "hazelink-backend";
}