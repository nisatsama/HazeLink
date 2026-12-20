import {
  DynamoDBClient,
  PutItemCommand,
  PutItemCommandInput,
  GetItemCommand,
  GetItemCommandInput,
  QueryCommand,
  QueryCommandInput,
} from "@aws-sdk/client-dynamodb";
import {
  marshall,
  unmarshall,
} from "@aws-sdk/util-dynamodb";

// Type imports defined inline to avoid module resolution issues in this environment
type StopStatusCategory =
  | "ACTIVE"
  | "LIMITED_CAPACITY"
  | "FOG_DELAY"
  | "POSSIBLY_DISRUPTED"
  | "UNKNOWN"
  | "CONFLICTING_REPORTS";

type ObservationRecord = {
  reportId: string;
  stopId: string;
  eventType: string;
  reporterId: string;
  receivedAt: string;
  status: StopStatusCategory;
  evidenceStrength: number;
};

/**
 * Repository for observation-related DynamoDB operations.
 *
 * All methods accept a partially configured DynamoDBClient so that tests can
 * inject a mock client without requiring AWS credentials.
 *
 * Schema decisions (documented in ENGINEERING_DECISIONS.md):
 * - Observations table: partition key = stopId, sort key = receivedAt.
 *   This enables efficient fetching of recent observations per stop.
 * - reportId is stored as an attribute (not part of the key) for idempotency lookups.
 * - GSI on reportId enables fast duplicate checks.
 */
const getObservationsTable = (): string =>
  process.env.OBSERVATIONS_TABLE || "OBSERVATIONS_TABLE_PLACEHOLDER";

const getStopStatusesTable = (): string =>
  process.env.STOP_STATUSES_TABLE || "STOP_STATUSES_TABLE_PLACEHOLDER";

export interface StoredStopStatus {
  stopId: string;
  status: StopStatusCategory;
  evidenceStrength: number;
  latestObservationAt: string;
  explanation: string;
  updatedAt?: string;
}

export class DynamoDbRepository {
  private client: DynamoDBClient;

  constructor(client?: DynamoDBClient) {
    this.client = client || new DynamoDBClient({});
  }

  /** Get the DynamoDB client (for testing injection) */
  getClient(): DynamoDBClient {
    return this.client;
  }

  /**
   * Store a new observation record.
   *
   * @param record The observation record to persist.
   * @returns Promise resolving to the stored item.
   */
  async storeObservation(
    record: Omit<ObservationRecord, "reporterIsPseudonymous"> & {
      receivedAt: string;
    }
  ): Promise<void> {
    const input: PutItemCommandInput = {
      TableName: getObservationsTable(),
      Item: marshall({
        stopId: record.stopId,
        receivedAt: record.receivedAt,
        reportId: record.reportId,
        eventType: record.eventType,
        reporterId: record.reporterId,
        status: record.status,
        evidenceStrength: record.evidenceStrength,
      }),
    };

    await this.client.send(new PutItemCommand(input));
  }

  /**
   * Retrieve an observation by its report ID (idempotency check).
   *
   * @param reportId The unique report identifier.
   * @returns The existing observation if found, null otherwise.
   */
  async getObservationByReportId(
    reportId: string
  ): Promise<ObservationRecord | null> {
    const input: QueryCommandInput = {
      TableName: getObservationsTable(),
      IndexName: "reportId-index",
      KeyConditionExpression: "reportId = :rid",
      ExpressionAttributeValues: {
        ":rid": { S: reportId },
      },
      Limit: 1,
    };

    const command = new QueryCommand(input);
    const response = await this.client.send(command);

    if (!response.Items || response.Items.length === 0) {
      return null;
    }

    const item = unmarshall(response.Items[0]) as ObservationRecord;
    return {
      reportId: item.reportId,
      stopId: item.stopId,
      eventType: item.eventType,
      reporterId: item.reporterId,
      receivedAt: item.receivedAt,
      status: item.status as StopStatusCategory,
      evidenceStrength: item.evidenceStrength as number,
    };
  }

  /**
   * Fetch recent observations for a given stop, ordered by receivedAt (newest first).
   *
   * @param stopId The stop identifier.
   * @param limit Maximum number of observations to return (default: 20).
   * @returns Array of observation records, newest first.
   */
  async getRecentObservations(
    stopId: string,
    limit?: number
  ): Promise<ObservationRecord[]> {
    const params: QueryCommandInput = {
      TableName: getObservationsTable(),
      KeyConditionExpression: "stopId = :sk",
      ExpressionAttributeValues: {
        ":sk": { S: stopId },
      },
      ScanIndexForward: false, // newest first
      Limit: limit || 20,
    };

    const command = new QueryCommand(params);
    const response = await this.client.send(command);

    if (!response.Items || response.Items.length === 0) {
      return [];
    }

    return response.Items
      .map((item) => unmarshall(item) as ObservationRecord)
      .filter(
        (record): record is ObservationRecord =>
          record.stopId != null &&
          record.receivedAt != null &&
          record.eventType != null &&
          record.reportId != null
      )
      .sort((a, b) =>
        new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime()
      );
  }

  /**
   * Fetch current calculated stop status from DynamoDB.
   */
  async getStopStatus(stopId: string): Promise<StoredStopStatus | null> {
    const input: GetItemCommandInput = {
      TableName: getStopStatusesTable(),
      Key: {
        stopId: { S: stopId },
      },
    };

    const response = await this.client.send(new GetItemCommand(input));
    if (!response.Item) {
      return null;
    }

    return unmarshall(response.Item) as StoredStopStatus;
  }

  /**
   * Update the calculated stop status in DynamoDB.
   *
   * @param stopId The stop identifier.
   * @param status The new status category.
   * @param evidenceStrength The evidence strength score (0-100).
   * @param latestObservationAt ISO timestamp of the latest observation.
   * @param explanation Human-readable explanation of the status.
   */
  async updateStopStatus(
    stopId: string,
    status: StopStatusCategory,
    evidenceStrength: number,
    latestObservationAt: string,
    explanation: string
  ): Promise<void> {
    const input: PutItemCommandInput = {
      TableName: getStopStatusesTable(),
      Item: marshall({
        stopId,
        status,
        evidenceStrength,
        latestObservationAt,
        explanation,
        updatedAt: new Date().toISOString(),
      }),
    };

    await this.client.send(new PutItemCommand(input));
  }
}

/** Export a singleton instance for use throughout the application */
export const repository = new DynamoDbRepository();
