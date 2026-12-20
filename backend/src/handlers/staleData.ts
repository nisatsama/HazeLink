/**
 * HazeLink — Stale-Data Evaluation Lambda Handler
 *
 * Triggered periodically by EventBridge Scheduler to re-evaluate stop statuses
 * as observations age past the freshness window, ensuring stale reports do not
 * establish current status (without relying on DynamoDB TTL).
 */
import { DEMO_ROUTES } from "../domain/catalog";
import { process as statusEngineProcess, type StatusEngineConfig, type ObservationRecord, type EventType } from "../domain/statusEngine";
import { repository } from "../repositories/dynamoRepository";

const getEngineConfig = (): Partial<StatusEngineConfig> => ({
  freshnessWindowSeconds: Number(process.env.FRESHNESS_WINDOW_SECONDS || 600),
  tauSeconds: Number(process.env.TAU_SECONDS || 600),
  minReporters: Number(process.env.MIN_REPORTERS || 2),
  minAgreement: Number(process.env.MIN_AGREEMENT || 0.67),
});

export const handler = async (): Promise<{ evaluatedStops: number }> => {
  const stops = DEMO_ROUTES.flatMap((route) => route.stops);
  const config = getEngineConfig();
  const now = new Date();
  let evaluatedStops = 0;

  for (const stop of stops) {
    try {
      const recent = await repository.getRecentObservations(stop.stopId, 50);
      const observations: ObservationRecord[] = recent.map((obs) => ({
        reportId: obs.reportId,
        stopId: obs.stopId,
        eventType: obs.eventType as EventType,
        reporterId: obs.reporterId,
        receivedAt: obs.receivedAt,
        reporterIsPseudonymous: true,
      }));

      const result = statusEngineProcess(observations, now, config);
      await repository.updateStopStatus(
        stop.stopId,
        result.status,
        result.evidenceStrength,
        result.lastUpdated,
        result.explanation
      );
      evaluatedStops++;
    } catch (error) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "stale_data_evaluation_error",
          stopId: stop.stopId,
          message: (error as Error).message,
        })
      );
    }
  }

  console.log(
    JSON.stringify({
      level: "info",
      event: "stale_data_evaluation_complete",
      evaluatedStops,
    })
  );

  return { evaluatedStops };
};
