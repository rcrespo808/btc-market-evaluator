import { DemoBanner } from '../../components/demo-banner';
import { Topbar } from '../../components/topbar';
import { SystemHealthPanel } from '../../components/system-health-panel';
import { loadDataQuality, loadHealth } from '../../lib/health';

export const dynamic = 'force-dynamic';

export default async function SystemHealthPage() {
  const [health, dataQuality] = await Promise.all([loadHealth(), loadDataQuality()]);

  return (
    <main className="shell system-health-shell">
      <DemoBanner />
      <Topbar active="system" />
      <section className="trades-heading">
        <div>
          <p className="eyebrow">Infrastructure</p>
          <h1>System health</h1>
          <p className="conclusion-copy">Full collector and stream health for the evaluation pipeline.</p>
        </div>
      </section>
      <SystemHealthPanel initialHealth={health} initialDataQuality={dataQuality} />
    </main>
  );
}
