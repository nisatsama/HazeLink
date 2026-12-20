/**
 * HazeLink — Route Selector Component
 *
 * Allows users to select a route from available options.
 * Populated with demo routes from the local API.
 */

import { useEffect, useState } from "react";
import { LOCAL_API_BASE, fetchRoutesLocal } from "../localApi";

export interface RouteSelectorProps {
  /** Currently selected route ID */
  selectedRoute?: string;
  /** Callback when route selection changes */
  onRouteChange: (routeId: string) => void;
  /** Optional label/heading above the selector */
  label?: string;
}

export const RouteSelector: React.FC<RouteSelectorProps> = ({
  selectedRoute,
  onRouteChange,
  label,
}) => {
  const [routes, setRoutes] = useState<{
    routeId: string;
    name: string;
    description: string;
    stops: { stopId: string; name: string; routeId: string }[];
  }[]>([]);

  useEffect(() => {
    const r = fetchRoutesLocal();
    setRoutes(r.routes);
  }, []);

  if (routes.length === 0) {
    return <p>Loading routes...</p>;
  }

  return (
    <div style={{ width: "100%" }}>
      {label && <h4 className="text-sm font-medium text-slate-600 mb-2">{label}</h4>}

      <select
        value={selectedRoute || ""}
        onChange={(e) => onRouteChange(e.target.value)}
        className="w-full rounded border border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:ring-offset-slate-100 px-3 py-2 text-sm shadow-sm"
        aria-label="Select route"
      >
        <option value="" disabled>
          Select a route
        </option>
        {routes.map((route) => (
          <option key={route.routeId} value={route.routeId}>
            {route.name}
          </option>
        ))}
      </select>
    </div>
  );
};
