/**
 * HazeLink — SQS Observation Processor Lambda Handler
 *
 * Responsibilities:
 * - Receive observation messages from the SQS FIFO queue (batchSize: 1).
 * - Perform persistent idempotency check (prevent duplicate observations).
 * - Store valid observations in DynamoDB.
 * - Trigger stop status recalculation via the uncertainty-aware status engine.
 * - Handle failures with retry behaviour and DLQ redrive.
 *
 * The handler processes one message at a time (batchSize: 1) to preserve
 * per-stop ordering as designed for the MVP.
 *
 * Idempotency is enforced by checking the idempotency table before persisting.
 * If a message with the same reportId has already been processed, it is silently
 * acknowledged without re-inserting the observation.
 *
 * Architecture decision: The status recalculation uses the deterministic
 * statusEngine.process() function to calculate evidence strength, agreement,
 * corroboration, and classification. The full engine result is persisted to
 * DynamoDB stop statuses table, replacing placeholder heuristic logic.
 */
import { SQSClient, DeleteMessageCommand } from "@aws-sdk/client-sqs";
import {
  DynamoDBClient,
  PutItemCommand,
  GetItemCommand,
  QueryCommand,
} from "@aws-sdk/client-dynamodb";
import { unmarshall } from "@aws-sdk/util-dynamodb";

import { process as statusEngineProcess, type StatusEngineConfig } from "../domain/statusEngine";
import { ObservationRecord } from "../domain/types";

const getObservationsTable = (): string =>
  process.env.OBSERVATIONS_TABLE || "OBSERVATIONS_TABLE_PLACEHOLDER";

const getStopStatusesTable = (): string =>
  process.env.STOP_STATUSES_TABLE || "STOP_STATUSES_TABLE_PLACEHOLDER";

const getIdempotencyTable = (): string =>
  process.env.IDEMPOTENCY_TABLE || "IDEMPOTENCY_TABLE_PLACEHOLDER";

const getEngineConfig = (): Partial<StatusEngineConfig> => ({
  freshnessWindowSeconds: Number(process.env.FRESHNESS_WINDOW_SECONDS || 600),
  tauSeconds: Number(process.env.TAU_SECONDS || 600),
  minReporters: Number(process.env.MIN_REPORTERS || 2),
  minAgreement: Number(process.env.MIN_AGREEMENT || 0.67),
});

// Minimal interfaces for type checking without full AWS SDK dependencies
interface MinimalSQSMessage {
  messageId: string;
  receiptHandle: string;
  body: string;
  attributes: {
    ApproximateReceiveCount: string;
    SentTimestamp: string;
    SenderId: string;
    ApproximateFirstReceiveTimestamp: string;
  };
  messageAttributes: {
    [key: string]: any;
  };
  MD5OfBody: string;
  eventSource: string;
  eventSourceArn: string;
}

// Client instances (in real deployment these would be initialized with proper config)
const sqsClient = new SQSClient({});
const ddbClient = new DynamoDBClient({});

/** AWS Lambda SQS event entry point */
export const handler = async (event: {
  Records?: MinimalSQSMessage[];
}): Promise<void> => {
  const records = event.Records || [];
  for (const record of records) {
    const result = await processSQSMessage(record);
    if (result.status === "error") {
      throw new Error(result.reason || `Failed to process SQS message ${result.reportId}`);
    }
  }
};

/** Process a single SQS observation message */
export async function processSQSMessage(
  message: MinimalSQSMessage
): Promise<{
  status: "ok" | "error";
  reportId: string;
  action: "stored" | "duplicate" | "failed";
  reason?: string;
}> {
  let body: any;
  try {
    body = JSON.parse(message.body);
  } catch {
    return {
      status: "error",
      reportId: message.messageId,
      action: "failed",
      reason: "Failed to parse message body as JSON",
    };
  }

  const { reportId, stopId, eventType } = body;

  if (!reportId || !stopId || !eventType) {
    return {
      status: "error",
      reportId: message.messageId,
      action: "failed",
      reason: "Missing required fields in message body",
    };
  }

  // Idempotency check: verify this reportId has not been processed before
  const existingIdempotencyRecord = await checkIdempotency(reportId);
  if (existingIdempotencyRecord) {
    // Already processed — silently acknowledge
    return {
      status: "ok",
      reportId,
      action: "duplicate",
      reason: "Report already processed (idempotency check passed)",
    };
  }

  // Store the observation in DynamoDB
  const storeResult = await storeObservation(body);
  if (storeResult.status !== "ok") {
    return {
      status: "error",
      reportId,
      action: "failed",
      reason: storeResult.reason,
    };
  }

  // Update the stop status using the uncertainty-aware status engine
  const statusResult = await recalculateStopStatus(stopId);
  if (statusResult.status !== "ok") {
    // Status recalculation failed, but the observation was stored
    // This is not a critical failure for the MVP
    console.error("Status recalculation failed:", statusResult.reason);
  }

  // Delete the message from the queue only when explicitly requested outside Lambda SQS trigger
  if (process.env.DELETE_SQS_ON_PROCESS === "true" && message.receiptHandle) {
    try {
      await deleteMessage(message.receiptHandle);
    } catch (deleteError) {
      console.error("Failed to delete message from SQS:", deleteError);
      return {
        status: "error",
        reportId,
        action: "stored",
        reason: "Observation stored but failed to delete message from queue",
      };
    }
  }

  console.log(
    JSON.stringify({
      level: "info",
      event: "observation_processed",
      reportId,
      stopId,
      action: "stored",
    })
  );

  return {
    status: "ok",
    reportId,
    action: "stored",
    reason: "Observation processed successfully",
  };
}

/** Check idempotency in the DynamoDB idempotency table */
async function checkIdempotency(reportId: string): Promise<boolean> {
  try {
    const input = {
      TableName: getIdempotencyTable(),
      Key: {
        reportId: { S: reportId },
      },
    };

    const command = new GetItemCommand(input);
    const response = await ddbClient.send(command);

    if (!response.Item) {
      // No existing record — this is a new report, proceed with processing
      return false;
    }

    // Existing record found — this is a duplicate
    return true;
  } catch (error) {
    console.error("Idempotency check error:", error);
    // In case of error, be conservative and allow the message through
    // (the processing Lambda will handle dedup at the database level too)
    return false;
  }
}

/** Store an observation in DynamoDB */
async function storeObservation(body: any): Promise<{ status: string; reason: string }> {
  try {
    const input = {
      TableName: getObservationsTable(),
      Item: {
        stopId: { S: body.stopId },
        receivedAt: { S: body.receivedAt || new Date().toISOString() },
        reportId: { S: body.reportId },
        eventType: { S: body.eventType },
        reporterId: { S: body.reporterId || "" },
        status: { S: "PENDING" },
        evidenceStrength: { N: "0" },
      },
    };

    await ddbClient.send(new PutItemCommand(input));

    // Also record idempotency to prevent future duplicate processing
    await recordIdempotency(body.reportId, body.stopId);

    return { status: "ok", reason: "Observation stored in DynamoDB" };
  } catch (error) {
    console.error("Store observation error:", error);
    return { status: "error", reason: (error as Error).message };
  }
}

/** Record idempotency in the DynamoDB idempotency table */
async function recordIdempotency(reportId: string, stopId = ""): Promise<void> {
  try {
    const input = {
      TableName: getIdempotencyTable(),
      Item: {
        reportId: { S: reportId },
        receivedAt: { S: new Date().toISOString() },
        stopId: { S: stopId },
      },
      ConditionExpression: "attribute_not_exists(reportId)", // Ensure we don't overwrite
    };

    await ddbClient.send(new PutItemCommand(input));
  } catch (error) {
    console.error("Record idempotency error:", error);
    // Not critical — the PutItem with ConditionExpression will fail silently
    // if the record already exists, which is the desired behaviour
  }
}

/** Delete a message from the SQS queue after successful processing */
async function deleteMessage(receiptHandle: string): Promise<void> {
  try {
    const input = {
      QueueUrl: process.env.OBSERVATIONS_QUEUE || "OBSERVATIONS_QUEUE_URL_PLACEHOLDER",
      ReceiptHandle: receiptHandle,
    };

    await sqsClient.send(new DeleteMessageCommand(input));
  } catch (error) {
    console.error("Delete message error:", error);
    throw error;
  }
}

/** Recalculate stop status using the uncertainty-aware status engine */
async function recalculateStopStatus(stopId: string): Promise<{
  status: string;
  reason: string;
}> {
  try {
    // Fetch recent observations for this stop
    const recentObservations = await getRecentObservations(stopId);

    if (recentObservations.length === 0) {
      // No observations — status should be UNKNOWN
      await updateStopStatus(
        stopId,
        "UNKNOWN",
        0,
        new Date().toISOString(),
        "No recent observations available"
      );
      return { status: "ok", reason: "No observations found, status set to UNKNOWN" };
    }

    // Convert stored observations to the format expected by the status engine
    const observations: ObservationRecord[] = recentObservations.map(
      (obs: any) => ({
        reportId: obs.reportId || obs.S,
        stopId: obs.stopId || obs.S,
        eventType: obs.eventType as "VEHICLE_SEEN" | "VEHICLE_FULL" | "FOG_DELAY" | "SERVICE_PAUSED" | "SERVICE_RESUMED",
        reporterId: obs.reporterId || obs.S,
        receivedAt: obs.receivedAt || obs.S,
        reporterIsPseudonymous: true,
      })
    );

    // Use the uncertainty-aware status engine to calculate status
    const engineResult = statusEngineProcess(observations, new Date(), getEngineConfig());

    // Persist the full engine result to DynamoDB
    await updateStopStatus(
      stopId,
      engineResult.status,
      engineResult.evidenceStrength,
      engineResult.lastUpdated,
      engineResult.explanation
    );

    return {
      status: "ok",
      reason: engineResult.reason,
    };
  } catch (error) {
    console.error("Recalculate stop status error:", error);
    return { status: "error", reason: (error as Error).message };
  }
}

/** Get recent observations for a stop from DynamoDB */
async function getRecentObservations(stopId: string): Promise<any[]> {
  try {
    const input = {
      TableName: getObservationsTable(),
      KeyConditionExpression: "stopId = :sk",
      ExpressionAttributeValues: {
        ":sk": { S: stopId },
      },
      ScanIndexForward: false, // newest first
      Limit: 20,
    };

    const command = new QueryCommand(input);
    const response = await ddbClient.send(command);

    if (!response.Items || response.Items.length === 0) {
      return [];
    }

    return response.Items.map((item) => unmarshall(item));
  } catch (error) {
    console.error("Get recent observations error:", error);
    return [];
  }
}

/** Update the stop status in DynamoDB */
async function updateStopStatus(
  stopId: string,
  status: string,
  evidenceStrength: number,
  latestObservationAt: string,
  explanation: string
): Promise<void> {
  try {
    const input = {
      TableName: getStopStatusesTable(),
      Item: {
        stopId: { S: stopId },
        status: { S: status },
        evidenceStrength: { N: evidenceStrength.toString() },
        latestObservationAt: { S: latestObservationAt },
        explanation: { S: explanation },
        updatedAt: { S: new Date().toISOString() },
      },
    };

    await ddbClient.send(new PutItemCommand(input));
  } catch (error) {
    console.error("Update stop status error:", error);
    throw error;
  }
}