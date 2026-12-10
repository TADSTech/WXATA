const TONE: Record<string, string> = {
  CONNECTED: 'bg-success-base',
  CONNECTING: 'bg-warning-base',
  DISCONNECTED: 'bg-danger-base',
};

/** Status lamp: pulses only while the socket is live. */
export function StatusLamp({ state }: { state: string }) {
  const tone = TONE[state] ?? 'bg-danger-base';
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-2 w-2 rounded-full ${tone} ${state === 'CONNECTED' ? 'animate-pulse' : ''}`}
    />
  );
}
