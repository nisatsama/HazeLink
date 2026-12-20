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
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";

const sqsClient = new SQSClient({});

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
  const queueUrl = process.env.OBSERVATIONS_QUEUE;
  if (!queueUrl) {
    throw new Error("OBSERVATIONS_QUEUE environment variable is not configured");
  }

  const command = new SendMessageCommand({
    QueueUrl: queueUrl,
    MessageBody: JSON.stringify(payload),
    MessageGroupId: payload.stopId,
    MessageDeduplicationId: payload.reportId,
  });

  const result = await sqsClient.send(command);
  const messageId = result.MessageId || payload.reportId;

  console.log(
    JSON.stringify({
      level: "info",
      event: "sqs_message_sent",
      messageId,
      stopId: payload.stopId,
      reportId: payload.reportId,
    })
  );

  return messageId;
}
