/**
 * HazeLink Logo Component
 *
 * Simple wordmark/logo for the application.
 * Deep slate typography with teal accent.
 */

export const Logo: React.FC = () => {
  return (
    <h1
      style={{
        color: "#1e293b",
        fontWeight: 600,
        letterSpacing: "-0.02em",
        fontFamily:
          "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif",
      }}
    >
      HazeLink
    </h1>
  );
};
