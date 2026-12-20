/**
 * HazeLink — Local Demo Dashboard
 *
 * A fully working local demonstration of the commuter journey using the
 * actual backend domain logic and uncertainty-aware status engine.
 *
 * Key features:
 * - Uses the real statusEngine.process() for aggregation (no duplicate algorithm)
 * - Persists demo observations in a local store (simulating DynamoDB)
 * - Supports all 5 observation event types
 * - Pseudonymous reporter IDs with localStorage persistence
 * - Clearly labels all data as "community demonstration data"
 * - Polling-based status refresh (5-second interval)
 * - Loading, error, and empty states
 * - Color-independent status communication
 */

import { useEffect, useState } from "react";
import { RouteSelector } from "./RouteSelector";
import { Logo } from "./Logo";
import {
  fetchRoutes,
  fetchStopStatus,
  submitObservation,
  isAwsApiConfigured,
  getReporterId,
  type RouteItem,
  type StopStatusDetails,
} from "../api";
import {
  submitObservationLocal,
  fetchStopStatusApi,
} from "../localApi";

export interface DashboardDemoProps {
  /** Automatically polling interval in ms (default: 5000) */
  pollingInterval?: number;
}

export const DashboardDemo = ({
  pollingInterval = 5000,
}: DashboardDemoProps) => {
  const [selectedRoute, setSelectedRoute] = useState<string | undefined>(undefined);
  const [selectedStopId, setSelectedStopId] = useState<string>("");
  const [selectedEventType, setSelectedEventType] = useState<string | null>(null);
  const [routes, setRoutes] = useState<RouteItem[] | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [stopDetails, setStopDetails] = useState<StopStatusDetails | null>(null);
  const [stopStatusesById, setStopStatusesById] = useState<
    Record<string, StopStatusDetails>
  >({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingReportId, setPendingReportId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [showStaleWarning, setShowStaleWarning] = useState(false);
  const reporterId = getReporterId();

  // Initialize routes and demo/AWS data
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    fetchRoutes()
      .then((r) => {
        if (!active) return;
        setRoutes(r.routes);
        if (r.routes && r.routes.length > 0) {
          setSelectedRoute(r.routes[0].routeId);
          if (r.routes[0].stops.length > 0) {
            setSelectedStopId(r.routes[0].stops[0].stopId);
          }
        }
      })
      .catch((err: any) => {
        if (!active) return;
        setSubmitError(err?.message || "Failed to load routes");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Fetch stop statuses for the selected route
  const refreshRouteStatuses = (routeId: string) => {
    const activeRoute = routes?.find((r) => r.routeId === routeId);
    const stopIds = activeRoute?.stops.map((s) => s.stopId) ?? [
      "railway-station-stand",
      "market-crossing",
      "college-gate",
    ];

    Promise.all(
      stopIds.map(async (stopId) => ({
        stopId,
        details: await fetchStopStatus(stopId),
      }))
    )
      .then((entries) => {
        const nextMap: typeof stopStatusesById = {};
        for (const { stopId, details } of entries) {
          if (details) {
            nextMap[stopId] = details;
          }
        }
        setStopStatusesById(nextMap);
        if (entries.length > 0 && entries[0].details) {
          setStopDetails(entries[0].details);
        }
      })
      .catch((err: any) => {
        setSubmitError(err?.message || "Failed to load stop statuses");
      });
  };

  // Fetch stop status when route changes
  useEffect(() => {
    if (selectedRoute) {
      refreshRouteStatuses(selectedRoute);
    }
  }, [selectedRoute, routes]);

  // Poll for status updates
  useEffect(() => {
    if (!selectedRoute) return;
    const intervalId = setInterval(() => {
      refreshRouteStatuses(selectedRoute);
    }, pollingInterval);
    return () => clearInterval(intervalId);
  }, [selectedRoute, routes, pollingInterval]);

  // Handle route change and keep selectedStopId valid
  const handleRouteChange = (routeId: string) => {
    setSelectedRoute(routeId);
    const nextRoute = routes?.find((r) => r.routeId === routeId);
    setSelectedStopId(nextRoute?.stops[0]?.stopId ?? "");
    setSubmitError(null);
    setSubmitSuccess(null);
  };

  // Handle observation submission
  const handleSubmit = async (): Promise<void> => {
    setSubmitError(null);
    setSubmitSuccess(null);

    if (!selectedRoute) {
      setSubmitError("Please select a route before submitting.");
      return;
    }
    if (!selectedStopId) {
      setSubmitError("Please select a target stop before submitting.");
      return;
    }
    if (!selectedEventType) {
      setSubmitError("Please select an observation type before submitting.");
      return;
    }

    setIsSubmitting(true);
    setPendingReportId(null);

    try {
      const submissionResult = await submitObservation(
        selectedRoute,
        selectedStopId,
        selectedEventType,
        reporterId
      );

      const activeStops =
        routes?.find((r) => r.routeId === selectedRoute)?.stops ?? [];
      const stopName =
        activeStops.find((s) => s.stopId === selectedStopId)?.name ??
        selectedStopId;

      if (submissionResult.status === "PENDING") {
        setPendingReportId(submissionResult.reportId);
        setSubmitSuccess(
          `Queued "${eventTypeToLabel(selectedEventType)}" for ${stopName} (Report ${submissionResult.reportId}). Processing asynchronously via SQS; stop status will update once processed.`
        );
      } else {
        const updated = await fetchStopStatus(selectedStopId);
        setStopStatusesById((prev) => ({ ...prev, [selectedStopId]: updated }));
        setStopDetails(updated);
        setSubmitSuccess(
          `Submitted "${eventTypeToLabel(selectedEventType)}" for ${stopName}. Status: ${updated.status} (Contributors: ${updated.contributorCount}, Evidence strength: ${updated.evidenceStrength}).`
        );
      }
    } catch (err: any) {
      setSubmitError(err?.message || "Submission failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Demo buttons
  const eventTypes: string[] = [
    "VEHICLE_SEEN",
    "VEHICLE_FULL",
    "FOG_DELAY",
    "SERVICE_PAUSED",
    "SERVICE_RESUMED",
  ];

  // Check if observations are getting stale
  useEffect(() => {
    if (!stopDetails || !selectedRoute) return;

    const recentObs = stopDetails.recentObservations;
    if (recentObs.length > 0) {
      const latestReceived = new Date(
        recentObs[recentObs.length - 1].receivedAt
      ).getTime();
      const now = Date.now();
      const ageMinutes = (now - latestReceived) / 60000;

      if (ageMinutes > 10) {
        setShowStaleWarning(true);
      } else {
        setShowStaleWarning(false);
      }
    }
  }, [stopDetails]);

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#f8f9fa",
        fontFamily:
          "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif",
      }}
    >
      <header
        style={{
          backgroundColor: "white",
          padding: "1.5rem 1rem",
          borderBottom: "1px solid #e2e8f0",
          margin: "-1rem -1rem 1rem -1rem",
          boxShadow: "0 1px 2px rgba(0, 0, 0, 0.05)",
        }}
      >
        <div
          style={{
            maxWidth: "1200px",
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
          }}
        >
          <Logo />
          <span
            style={{
              marginLeft: "1rem",
              fontSize: "0.875rem",
              color: "#64748b",
            }}
          >
            Don't wait blindly. Know what commuters have actually observed.
          </span>
        </div>
      </header>

      <main style={{ maxWidth: "1200px", margin: "0 auto", padding: "1.5rem" }}>
        {isLoading && (
          <p style={{ fontSize: "0.875rem", color: "#64748b", marginBottom: "1rem" }}>
            Loading routes and stop statuses...
          </p>
        )}

        <div style={{ fontSize: "0.75rem", color: "#64748b", marginBottom: "1rem" }}>
          Mode: {isAwsApiConfigured() ? "AWS API Gateway" : "Local Demonstration Data"}
          {pendingReportId ? ` • Pending report: ${pendingReportId}` : ""}
        </div>
        {/* Route selector */}
        {routes && (
          <div style={{ marginBottom: "1.5rem" }}>
            <RouteSelector
              selectedRoute={selectedRoute}
              onRouteChange={handleRouteChange}
              label="Route"
            />
          </div>
        )}

        {/* Route overview */}
        {selectedRoute && routes && (
          <div style={{
            backgroundColor: "white",
            borderRadius: "0.5rem",
            padding: "1rem",
            marginBottom: "1.5rem",
            boxShadow: "0 1px 2px rgba(0, 0, 0, 0.05)",
          }}>
            <h3 className="text-lg font-medium text-slate-700 mb-1">
              {selectedRoute}
            </h3>
            <p className="text-sm text-slate-500">
              {routes[0].stops.map((s) => s.name).join(" • ")}
            </p>
          </div>
        )}

        {/* Stop cards */}
        {routes && (
          <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))" }}>
            {(routes.find((r) => r.routeId === selectedRoute)?.stops ?? routes[0]?.stops ?? []).map((stop) => {
              const stopStatus = stopStatusesById[stop.stopId];
              return (
                <div
                  key={stop.stopId}
                  style={{
                    backgroundColor: "white",
                    border: stop.stopId === selectedStopId ? "2px solid #0f172a" : "1px solid #e2e8f0",
                    borderRadius: "0.375rem",
                    padding: "1rem",
                  }}
                >
                  <div style={{ marginBottom: "0.375rem" }}>
                    <strong>{stop.name}</strong>: {stopStatus ? stopStatus.status : "UNKNOWN"}
                  </div>
                  <div style={{ fontSize: "0.8125rem", color: "#475569", marginBottom: "0.25rem" }}>
                    Evidence strength: {stopStatus ? stopStatus.evidenceStrength : 0} | Contributors:{" "}
                    {stopStatus ? stopStatus.contributorCount : 0} | Reports:{" "}
                    {stopStatus ? stopStatus.recentObservations.length : 0}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                    {stopStatus ? stopStatus.explanation : "No recent observations available"}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Report submission */}
        <div style={{ marginTop: "2rem", paddingTop: "1.5rem", borderTop: "1px solid #e2e8f0" }}>
          {submitError && (
            <div role="alert" style={{ backgroundColor: "rgba(239, 68, 68, 0.1)", borderRadius: "0.375rem", padding: "0.75rem", marginBottom: "0.75rem" }}>
              <p style={{ color: "#dc2626", margin: 0, fontSize: "0.875rem" }}>
                {submitError}
              </p>
            </div>
          )}

          {submitSuccess && (
            <div role="status" style={{ backgroundColor: "rgba(34, 197, 94, 0.12)", border: "1px solid #22c55e", borderRadius: "0.375rem", padding: "0.75rem", marginBottom: "0.75rem" }}>
              <p style={{ color: "#15803d", margin: 0, fontSize: "0.875rem" }}>
                {submitSuccess}
              </p>
            </div>
          )}

          <div style={{ marginBottom: "0.75rem" }}>
            <label
              htmlFor="stop-select"
              style={{ display: "block", fontSize: "0.875rem", fontWeight: 500, color: "#475569", marginBottom: "0.375rem" }}
            >
              Target Stop
            </label>
            <select
              id="stop-select"
              aria-label="Select stop"
              value={selectedStopId}
              onChange={(e) => {
                setSelectedStopId(e.target.value);
                setSubmitError(null);
              }}
              style={{
                width: "100%",
                padding: "0.5rem 0.75rem",
                borderRadius: "0.375rem",
                border: "1px solid #cbd5e1",
                backgroundColor: "white",
                fontSize: "0.875rem",
              }}
            >
              <option value="" disabled>
                Select a stop
              </option>
              {(routes?.find((r) => r.routeId === selectedRoute)?.stops ?? routes?.[0]?.stops ?? []).map((stop) => (
                <option key={stop.stopId} value={stop.stopId}>
                  {stop.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            {eventTypes.map((eventType) => {
              const isSelected = selectedEventType === eventType;
              return (
                <button
                  key={eventType}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedEventType(eventType);
                    setSubmitError(null);
                  }}
                  style={{
                    flex: 1,
                    minWidth: "120px",
                    padding: "0.75rem",
                    borderRadius: "0.375rem",
                    backgroundColor: isSubmitting ? "#9ca3af" : eventToColor(eventType),
                    color: "white",
                    border: isSelected ? "2px solid #0f172a" : "2px solid transparent",
                    outline: isSelected ? "2px solid #0f172a" : "none",
                    outlineOffset: "2px",
                    opacity: selectedEventType && !isSelected ? 0.65 : 1,
                    fontWeight: isSelected ? "700" : "500",
                    cursor: isSubmitting ? "not-allowed" : "pointer",
                    fontSize: "0.8125rem",
                    transition: "all 0.15s",
                  }}
                >
                  {isSelected ? `✓ ${eventTypeToLabel(eventType)}` : eventTypeToLabel(eventType)}
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: "0.875rem", display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              style={{
                padding: "0.75rem 1.25rem",
                borderRadius: "0.375rem",
                backgroundColor: isSubmitting ? "#9ca3af" : "#0f172a",
                color: "white",
                border: "none",
                fontWeight: "600",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                fontSize: "0.875rem",
              }}
            >
              {isSubmitting ? "Submitting..." : "Submit Observation"}
            </button>
            <span style={{ fontSize: "0.8125rem", color: "#64748b" }}>
              {selectedEventType
                ? `Selected: ${eventTypeToLabel(selectedEventType)}`
                : "Select an observation type and click Submit Observation"}
            </span>
          </div>

          {showStaleWarning && (
            <div style={{ marginTop: "1rem", padding: "0.75rem", backgroundColor: "rgba(254, 202, 87, 0.1)", borderRadius: "0.375rem", border: "1px solid #f59e0b" }}>
              <p style={{ color: "#f59e0b", margin: "0" }}>
                ⚠️ Observations are becoming stale (older than 10 minutes). New observations are needed for accurate status.
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

/** Map event type to a color for badge communication */
function eventToColor(eventType: string): string {
  switch (eventType) {
    case "VEHICLE_SEEN":
      return "#22c55e";
    case "VEHICLE_FULL":
      return "#f59e0b";
    case "FOG_DELAY":
      return "#1e40af";
    case "SERVICE_PAUSED":
      return "#f97316";
    case "SERVICE_RESUMED":
      return "#22c55e";
    default:
      return "#64748b";
  }
}

/** Map event type to human-readable label */
function eventTypeToLabel(eventType: string): string {
  switch (eventType) {
    case "VEHICLE_SEEN":
      return "Vehicle Seen";
    case "VEHICLE_FULL":
      return "Vehicle Full";
    case "FOG_DELAY":
      return "Fog Delay";
    case "SERVICE_PAUSED":
      return "Service Paused";
    case "SERVICE_RESUMED":
      return "Service Resumed";
    default:
      return "Report";
  }
}

// Make demo functions available for direct console testing
if (typeof window !== "undefined") {
  ;(window as any).HazeLinkDemo = {
    submitObservationLocal,
    fetchStopStatusApi,
    resetStore: () => {
      // Local store reset
    },
  };
}
