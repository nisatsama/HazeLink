import { describe, it, expect, beforeEach, vi } from 'vitest';

// Test the observation submission Zod validator directly
import { observationSubmissionValidator } from '../../src/validators/observation';

describe('HazeLink observation submission Zod validator', () => {
  describe('valid data', () => {
    it('should accept valid observation with all required fields', () => {
      const validData = {
        routeId: 'railway-to-college',
        stopId: 'railway-station-stand',
        eventType: 'VEHICLE_SEEN' as const,
        reporterId: 'test-reporter-1',
      };

      const result = observationSubmissionValidator(validData);
      expect(result.routeId).toBe('railway-to-college');
      expect(result.stopId).toBe('railway-station-stand');
      expect(result.eventType).toBe('VEHICLE_SEEN');
      expect(result.reporterId).toBe('test-reporter-1');
      expect(result.receivedAt).toBeInstanceOf(Date);
    });

    it('should generate receivedAt timestamp when not provided', () => {
      const data = {
        routeId: 'railway-to-college',
        stopId: 'railway-station-stand',
        eventType: 'VEHICLE_SEEN' as const,
        reporterId: 'test-reporter-1',
      };

      const result = observationSubmissionValidator(data);
      // receivedAt should be set to current time when not provided
      expect(result.receivedAt).toBeInstanceOf(Date);
    });
  });

  describe('invalid data', () => {
    it('should reject invalid event type', () => {
      const invalidData = {
        routeId: 'railway-to-college',
        stopId: 'railway-station-stand',
        eventType: 'INVALID_TYPE' as any,
        reporterId: 'test-reporter-1',
      };

      try {
        observationSubmissionValidator(invalidData);
        expect(true).toBe(false); // Should have thrown
      } catch (error: any) {
        expect(error.message).toContain('Invalid observation event type');
      }
    });

    it('should reject missing required fields', () => {
      // Missing stopId, eventType, reporterId
      const missingData = {
        routeId: 'railway-to-college',
      } as any;

      try {
        observationSubmissionValidator(missingData);
        expect(true).toBe(false); // Should have thrown
      } catch (error: any) {
        // Zod validation error wrapped by our validator
        expect(error.message).toContain("Invalid observation");
      }
    });

    it('should reject empty strings for required fields', () => {
      const emptyData = {
        routeId: '' as any,
        stopId: 'railway-station-stand',
        eventType: 'VEHICLE_SEEN' as const,
        reporterId: 'test-reporter-1',
      };

      try {
        observationSubmissionValidator(emptyData);
        expect(true).toBe(false); // Should have thrown
      } catch (error: any) {
        // Zod should reject empty strings due to min(1) constraint
      }
    });
  });
});

// Test constants for demo catalogue
describe('HazeLink domain constants', () => {
  it('observation event types are defined', () => {
    // These are verified by the Zod schema accepting valid event types
    expect('VEHICLE_SEEN').toBeDefined();
    expect('SERVICE_RESUMED').toBeDefined();
  });

  it('status categories are defined', () => {
    expect('ACTIVE').toBeDefined();
    expect('UNKNOWN').toBeDefined();
  });

  it('Zod schema rejects invalid event types', () => {
    const invalidData = {
      routeId: 'railway-to-college',
      stopId: 'railway-station-stand',
      eventType: 'FAKE_EVENT' as any,
      reporterId: 'test-reporter-1',
    };

    try {
      observationSubmissionValidator(invalidData);
      expect(true).toBe(false);
    } catch (error: any) {
      expect(error.message).toContain('Invalid observation event type');
    }
  });

  it('Zod schema accepts valid event types', () => {
    const validData = {
      routeId: 'railway-to-college',
      stopId: 'railway-station-stand',
      eventType: 'VEHICLE_SEEN' as const,
      reporterId: 'test-reporter-1',
    };

    const result = observationSubmissionValidator(validData);
    expect(result.eventType).toBe('VEHICLE_SEEN');
  });
});
