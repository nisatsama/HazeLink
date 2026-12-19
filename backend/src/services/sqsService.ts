/**
 * HazeLink — SQS Service
 *
 * Sends observation messages to the SQS FIFO queue for asynchronous processing.
 *
 * Design notes:
 * - Message group ID is set to the stopId to preserve per-stop ordering.
 * - Message deduplication ID is set to the reportId to prevent SQS-level
 *   duplicate delivery within the deduplication window.
 * - This is NOT a replacement for persistent database idempotency — the
 *   processing Lambda must still check the idempotency table before
 *   persisting.
 */

export async function sendToSQS(
  payload: {
    routeId: string;
    stopId: string;
    eventType: string;
    reporterId: string;
    reportId: string;
    receivedAt: string;
    timestamp: string;
  }
): Promise<string> {
  // In this environment, we simulate the SQS message sending
  // In production, this would use the AWS SDK SQS client
  const messageId = `msg-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

  // Log the simulated message
  console.log("SQS message sent (simulated):", {
    ...payload,
    messageGroupId: payload.stopId,
    messageDeduplicationId: payload.reportId,
  });

  return messageId;
}