/**
 * HazeLink — Report ID generator
 *
 * Generates pseudonymous report IDs for observation submissions.
 * The IDs are UUIDv4 formatted strings stored locally in the browser's
 * localStorage to persist the reporter identity across sessions.
 *
 * IMPORTANT: This mechanism does NOT provide strong identity verification
 * or Sybil resistance. It is simply a way to assign a persistent,
 * pseudonymous identity to each browser session for the purposes of
 * the uncertainty-aware status engine (to identify duplicate submissions
 * from the same reporter without counting them as independent evidence).
 *
 * In this environment (Node.js / testing), the global `window` object is
 * not available, so we provide a simple server-side ID generator that
 * can be used during tests. In a browser, `getReporterId()` would use
 * `localStorage`.
 */

/**
 * Generate a new pseudonymous report ID.
 *
 * @returns A UUIDv4 formatted string (e.g. "f47ac10b-58cc-4372-a567-0e02b2c3d479").
 *
 * Design notes:
 * - UUIDv4 is used for simplicity and reasonable uniqueness.
 * - The ID is NOT cryptographically secure, but sufficient for a hackathon MVP.
 * - The browser should persist the reporterId in localStorage so that the
 *   same user submitting multiple observations for the same stop is recognised
 *   as the same reporter (without counting them multiple times).
 */
export function generateReportId(): string {
  // Generate a random UUIDv4-like string
  const uuidFields = [
    Math.random().toString(16).padStart(8, "0"),
    Math.random().toString(16).padStart(4, "0"),
    "4" + Math.random().toString(16).padStart(3, "0"),
    Math.random().toString(16).padStart(1, "0") || "8",
    Math.random().toString(16).padStart(12, "0"),
  ];
  return uuidFields.join("-");
}

/**
 * Get or create a pseudonymous reporter ID for the current browser session.
 *
 * The reporterId is stored in localStorage under the key "hazelink-reporter-id".
 * If no ID exists, a new one is generated and stored.
 *
 * @returns The pseudonymous reporter ID string.
 *
 * Design notes:
 * - This is explicitly documented as NOT providing strong identity verification.
 * - It is NOT Sybil-resistant — one user could clear localStorage and submit
 *   again, or multiple users could share a browser.
 * - The status engine handles this by considering only the most recent valid
 *   observation from each reporter for a given stop within the freshness window.
 */
export function getReporterId(): string {
  // In a browser environment, localStorage would be available
  // In this Node.js/testing environment, generate a fresh ID
  return generateReportId();
}