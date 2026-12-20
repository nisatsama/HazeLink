import { describe, it, expect, vi, beforeEach } from "vitest";
import { SQSClient } from "@aws-sdk/client-sqs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { handler as ingestionHandler } from "../../src/handlers/ingestion";
import { handler as processorHandler } from "../../src/handlers/processor";
import { handler as queryHandler } from "../../src/handlers/query";
import { handler as staleDataHandler } from "../../src/handlers/staleData";

describe("AWS Serverless Handler Wiring", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.OBSERVATIONS_QUEUE = "https://sqs.ap-south-1.amazonaws.com/123456789012/test.fifo";
    process.env.OBSERVATIONS_TABLE = "test-observations";
    process.env.STOP_STATUSES_TABLE = "test-stop-statuses";
    process.env.IDEMPOTENCY_TABLE = "test-idempotency";
  });

  it("ingestion handler validates and sends to SQS FIFO with stopId group and reportId deduplication", async () => {
    const sqsSendSpy = vi
      .spyOn(SQSClient.prototype, "send")
      .mockResolvedValue({ MessageId: "sqs-msg-1" } as never);

    const res = await ingestionHandler({
      httpMethod: "POST",
      body: JSON.stringify({
        routeId: "railway-to-college",
        stopId: "railway-station-stand",
        eventType: "VEHICLE_SEEN",
        reporterId: "rep-1",
        reportId: "rep-uuid-1",
      }),
    });

    expect(res.statusCode).toBe(202);
    const parsed = JSON.parse(res.body || "{}");
    expect(parsed.accepted).toBe(true);
    expect(parsed.status).toBe("PENDING");
    expect(parsed.reportId).toMatch(/^[0-9a-f-]{36}$/i);

    expect(sqsSendSpy).toHaveBeenCalledTimes(1);
    const cmdInput = (sqsSendSpy.mock.calls[0][0] as any).input;
    expect(cmdInput.MessageGroupId).toBe("railway-station-stand");
    expect(cmdInput.MessageDeduplicationId).toBe(parsed.reportId);
  });

  it("processor handler persists observation, idempotency, and UNKNOWN status for 1 reporter", async () => {
    const ddbSendSpy = vi
      .spyOn(DynamoDBClient.prototype, "send")
      .mockImplementation(async (cmd: any) => {
        const name = cmd?.constructor?.name;
        if (name === "GetItemCommand") {
          return {} as never;
        }
        if (name === "QueryCommand") {
          return {
            Items: [
              {
                stopId: { S: "railway-station-stand" },
                receivedAt: { S: new Date().toISOString() },
                reportId: { S: "rep-uuid-1" },
                eventType: { S: "VEHICLE_SEEN" },
                reporterId: { S: "rep-1" },
              },
            ],
          } as never;
        }
        return {} as never;
      });

    await processorHandler({
      Records: [
        {
          messageId: "m1",
          receiptHandle: "rh1",
          body: JSON.stringify({
            reportId: "rep-uuid-1",
            stopId: "railway-station-stand",
            eventType: "VEHICLE_SEEN",
            reporterId: "rep-1",
            receivedAt: new Date().toISOString(),
          }),
          attributes: {
            ApproximateReceiveCount: "1",
            SentTimestamp: "0",
            SenderId: "s",
            ApproximateFirstReceiveTimestamp: "0",
          },
          messageAttributes: {},
          MD5OfBody: "",
          eventSource: "aws:sqs",
          eventSourceArn: "arn:aws:sqs:ap-south-1:123456789012:test.fifo",
        },
      ],
    });

    // GetItem (idempotency) + PutItem (obs) + PutItem (idempotency) + Query (recent) + PutItem (stop status)
    expect(ddbSendSpy.mock.calls.length).toBeGreaterThanOrEqual(5);
  });

  it("query handler returns health, routes, and UNKNOWN when stop has no status record", async () => {
    vi.spyOn(DynamoDBClient.prototype, "send").mockResolvedValue({} as never);

    const health = await queryHandler({ httpMethod: "GET", path: "/health" });
    expect(health.statusCode).toBe(200);
    expect(JSON.parse(health.body || "{}").status).toBe("ok");

    const routes = await queryHandler({ httpMethod: "GET", path: "/routes" });
    expect(routes.statusCode).toBe(200);
    expect(JSON.parse(routes.body || "{}").routes).toHaveLength(1);

    const status = await queryHandler({
      httpMethod: "GET",
      path: "/stops/railway-station-stand/status",
      pathParameters: { stopId: "railway-station-stand" },
    });
    expect(status.statusCode).toBe(200);
    expect(JSON.parse(status.body || "{}").status).toBe("UNKNOWN");
  });

  it("staleData handler evaluates all stops in DEMO_ROUTES", async () => {
    vi.spyOn(DynamoDBClient.prototype, "send").mockResolvedValue({ Items: [] } as never);
    const res = await staleDataHandler();
    expect(res.evaluatedStops).toBe(3);
  });
});
