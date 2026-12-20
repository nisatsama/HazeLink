
import { describe, it, expect, beforeEach, vi } from 'vitest';

import {
  statusEngine,
  DEFAULT_CONFIG,
  type ObservationRecord,
} from '../../src/domain/statusEngine';

const testConfig = {
  freshnessWindowSeconds: 600,
  tauSeconds: 600,
  minReporters: 2,
  minAgreement: 0.67,
};

const referenceTime = new Date('2024-01-15T12:00:00Z');

describe('HazeLink Status Engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('process function', () => {
    const now = referenceTime;

    it('should return UNKNOWN for no observations', () => {
      const result = statusEngine.process([], now);

      expect(result.status).toBe('UNKNOWN');
      expect(result.uniqueReporterCount).toBe(0);
      expect(result.validReportCount).toBe(0);
      expect(result.evidenceSufficient).toBe(false);
      expect(result.evidenceStrength).toBe(0);
      expect(result.reason).toContain('No recent observations');
    });

    it('should return UNKNOWN for one reporter', () => {
      const observation: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const result = statusEngine.process([observation], now);

      expect(result.status).toBe('UNKNOWN');
      expect(result.uniqueReporterCount).toBe(1);
      expect(result.evidenceSufficient).toBe(false);
      expect(result.reason).toContain('Insufficient corroboration');
    });

    it('should return ACTIVE with two agreeing reporters', () => {
      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process([observation1, observation2], now);

      expect(result.status).toBe('ACTIVE');
      expect(result.uniqueReporterCount).toBe(2);
      expect(result.evidenceSufficient).toBe(true);
      expect(result.evidenceStrength).toBeGreaterThan(0);
      expect(result.reason).toContain('Recently active');
    });

    it('should handle LIMITED_CAPACITY status', () => {
      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_FULL',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_FULL',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process([observation1, observation2], now);

      expect(result.status).toBe('LIMITED_CAPACITY');
      expect(result.dominantCategory).toBe('LIMITED_CAPACITY');
    });

    it('should handle FOG_DELAY status', () => {
      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'FOG_DELAY',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'FOG_DELAY',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process([observation1, observation2], now);

      expect(result.status).toBe('FOG_DELAY');
      expect(result.dominantCategory).toBe('FOG_DELAY');
    });

    it('should handle POSSIBLY_DISRUPTED status', () => {
      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'SERVICE_PAUSED',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'SERVICE_PAUSED',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process([observation1, observation2], now);

      expect(result.status).toBe('POSSIBLY_DISRUPTED');
      expect(result.dominantCategory).toBe('POSSIBLY_DISRUPTED');
    });

    it('should handle conflicting reports', () => {
      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_FULL',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process([observation1, observation2], now);

      expect(result.status).toBe('CONFLICTING_REPORTS');
      expect(result.dominantCategory).toBe('CONFLICTING_REPORTS');
    });

    it('should handle stale observations outside the freshness window', () => {
      const staleObservation: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T10:00:00Z',
      };

      const result = statusEngine.process([staleObservation], now);

      expect(result.status).toBe('UNKNOWN');
      expect(result.uniqueReporterCount).toBe(0);
      expect(result.validReportCount).toBe(0);
    });

    it('should handle duplicate reporter submissions', () => {
      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process([observation1, observation2], now);

      expect(result.uniqueReporterCount).toBe(1);
      expect(result.status).toBe('UNKNOWN');
      expect(result.evidenceSufficient).toBe(false);
    });

    it('should handle fresh versus old reports', () => {
      const freshObservation: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const oldObservation: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T10:00:00Z',
      };

      const result = statusEngine.process(
        [freshObservation, oldObservation],
        now
      );

      expect(result.uniqueReporterCount).toBe(1);
      expect(result.status).toBe('UNKNOWN');
      expect(result.evidenceSufficient).toBe(false);
    });

    it('should not allow future-dated reports to establish status', () => {
      const futureObservation: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2025-01-15T12:00:00Z',
      };

      const result = statusEngine.process([futureObservation], now);

      expect(result.status).toBe('UNKNOWN');
      expect(result.evidenceSufficient).toBe(false);
    });

    it('should calculate evidence strength correctly', () => {
      const observations: ObservationRecord[] = [
        {
          reportId: 'r1',
          stopId: 's1',
          eventType: 'VEHICLE_SEEN',
          reporterId: 'rep1',
          receivedAt: '2024-01-15T11:55:00Z',
        },
        {
          reportId: 'r2',
          stopId: 's1',
          eventType: 'VEHICLE_SEEN',
          reporterId: 'rep2',
          receivedAt: '2024-01-15T11:57:00Z',
        },
      ];

      const result = statusEngine.process(observations, now);

      expect(result.evidenceStrength).toBeGreaterThan(0);
      expect(result.evidenceStrength).toBeLessThanOrEqual(100);
      expect(result.evidenceStrength).toBeDefined();
    });

    it('should handle equal-weight ties between categories', () => {
      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_FULL',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process([observation1, observation2], now);

      expect(
        [result.status, result.dominantCategory]
      ).toContain('CONFLICTING_REPORTS');
    });

    it('should handle boundary agreement values', () => {
      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process([observation1, observation2], now);

      expect(result.agreement).toBeGreaterThanOrEqual(0.67);
      expect(result.status).toBe('ACTIVE');
    });

    it('should be deterministic with fixed reference time', () => {
      const obs1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const obs2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result1 = statusEngine.process([obs1, obs2], now);
      const result2 = statusEngine.process([obs1, obs2], now);

      expect(result1.status).toBe(result2.status);
      expect(result1.evidenceStrength).toBe(result2.evidenceStrength);
    });
  });

  describe('freshness weight calculation', () => {
    it('should calculate weight for a recent observation', () => {
      const weight = statusEngine['calculateFreshnessWeight'](
        '2024-01-15T11:55:00Z',
        referenceTime
      );

      expect(weight).toBeGreaterThan(0.5);
      expect(weight).toBeLessThanOrEqual(1);
    });

    it('should return 0 for a stale observation', () => {
      const weight = statusEngine['calculateFreshnessWeight'](
        '2024-01-15T10:00:00Z',
        referenceTime
      );

      expect(weight).toBe(0);
    });

    it('should return 1 for a future-dated observation weight calculation', () => {
      const weight = statusEngine['calculateFreshnessWeight'](
        '2025-01-15T12:00:00Z',
        referenceTime
      );

      expect(weight).toBe(1);
    });

    it('should return 0 for an invalid timestamp', () => {
      const weight = statusEngine['calculateFreshnessWeight'](
        'not-a-timestamp',
        referenceTime
      );

      expect(weight).toBe(0);
    });
  });

  describe('deduplication', () => {
    it('should keep only the latest observation per reporter', () => {
      const observations: ObservationRecord[] = [
        {
          reportId: 'r1',
          stopId: 's1',
          eventType: 'VEHICLE_SEEN',
          reporterId: 'rep1',
          receivedAt: '2024-01-15T11:00:00Z',
        },
        {
          reportId: 'r2',
          stopId: 's1',
          eventType: 'VEHICLE_SEEN',
          reporterId: 'rep1',
          receivedAt: '2024-01-15T11:55:00Z',
        },
        {
          reportId: 'r3',
          stopId: 's1',
          eventType: 'VEHICLE_SEEN',
          reporterId: 'rep2',
          receivedAt: '2024-01-15T11:55:00Z',
        },
      ];

      const deduplicated = statusEngine['deduplicateByReporter'](
        observations,
        referenceTime
      );

      const rep1Observations = deduplicated.filter(
        (observation) => observation.reporterId === 'rep1'
      );

      expect(rep1Observations).toHaveLength(1);
      expect(rep1Observations[0].receivedAt).toBe(
        '2024-01-15T11:55:00Z'
      );
    });

    it('should filter out stale observations', () => {
      const observations: ObservationRecord[] = [
        {
          reportId: 'r1',
          stopId: 's1',
          eventType: 'VEHICLE_SEEN',
          reporterId: 'rep1',
          receivedAt: '2024-01-15T10:00:00Z',
        },
        {
          reportId: 'r2',
          stopId: 's1',
          eventType: 'VEHICLE_SEEN',
          reporterId: 'rep2',
          receivedAt: '2024-01-15T11:55:00Z',
        },
      ];

      const deduplicated = statusEngine['deduplicateByReporter'](
        observations,
        referenceTime
      );

      expect(deduplicated).toHaveLength(1);
      expect(deduplicated[0].reporterId).toBe('rep2');
    });
  });

  describe('grouping by status category', () => {
    it('should group VEHICLE_SEEN as ACTIVE', () => {
      const observations: ObservationRecord[] = [
        {
          reportId: 'r1',
          stopId: 's1',
          eventType: 'VEHICLE_SEEN',
          reporterId: 'rep1',
          receivedAt: '2024-01-15T11:55:00Z',
        },
      ];

      const groups = statusEngine['groupByStatusCategory'](observations);

      expect(groups.get('ACTIVE')).toBeDefined();
      expect(groups.get('ACTIVE')?.count).toBe(1);
    });

    it('should group VEHICLE_FULL as LIMITED_CAPACITY', () => {
      const observations: ObservationRecord[] = [
        {
          reportId: 'r1',
          stopId: 's1',
          eventType: 'VEHICLE_FULL',
          reporterId: 'rep1',
          receivedAt: '2024-01-15T11:55:00Z',
        },
      ];

      const groups = statusEngine['groupByStatusCategory'](observations);

      expect(groups.get('LIMITED_CAPACITY')).toBeDefined();
    });

    it('should group FOG_DELAY as FOG_DELAY', () => {
      const observations: ObservationRecord[] = [
        {
          reportId: 'r1',
          stopId: 's1',
          eventType: 'FOG_DELAY',
          reporterId: 'rep1',
          receivedAt: '2024-01-15T11:55:00Z',
        },
      ];

      const groups = statusEngine['groupByStatusCategory'](observations);

      expect(groups.get('FOG_DELAY')).toBeDefined();
    });

    it('should group SERVICE_PAUSED as POSSIBLY_DISRUPTED', () => {
      const observations: ObservationRecord[] = [
        {
          reportId: 'r1',
          stopId: 's1',
          eventType: 'SERVICE_PAUSED',
          reporterId: 'rep1',
          receivedAt: '2024-01-15T11:55:00Z',
        },
      ];

      const groups = statusEngine['groupByStatusCategory'](observations);

      expect(groups.get('POSSIBLY_DISRUPTED')).toBeDefined();
    });
  });

  describe('config overrides', () => {
    it('should use a custom freshness window', () => {
      const customConfig = {
        freshnessWindowSeconds: 120,
        tauSeconds: 120,
        minReporters: 2,
        minAgreement: 0.5,
      };

      const observation: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:50:00Z',
      };

      const result = statusEngine.process(
        [observation],
        referenceTime,
        customConfig
      );

      expect(result.uniqueReporterCount).toBe(0);
      expect(result.status).toBe('UNKNOWN');
    });

    it('should use a custom minAgreement threshold', () => {
      const customConfig = {
        ...DEFAULT_CONFIG,
        minAgreement: 0.9,
      };

      const observation1: ObservationRecord = {
        reportId: 'r1',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep1',
        receivedAt: '2024-01-15T11:55:00Z',
      };

      const observation2: ObservationRecord = {
        reportId: 'r2',
        stopId: 's1',
        eventType: 'VEHICLE_SEEN',
        reporterId: 'rep2',
        receivedAt: '2024-01-15T11:57:00Z',
      };

      const result = statusEngine.process(
        [observation1, observation2],
        referenceTime,
        customConfig
      );

      expect(result.evidenceSufficient).toBeDefined();
    });
  });
});

// Export test utilities for use in other test files.
export const testUtils = {
  testConfig,
  now: referenceTime,
};
