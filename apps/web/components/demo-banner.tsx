export function DemoBanner() {
  if (process.env.NEXT_PUBLIC_DEMO_MODE !== 'true') return null;
  return (
    <aside className="demo-banner" role="status">
      <strong>Demo</strong>
      <span>Illustrative data — not connected to a live evaluation engine.</span>
    </aside>
  );
}
