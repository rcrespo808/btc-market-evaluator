import { DemoBanner } from '../../../components/demo-banner';
import { Topbar } from '../../../components/topbar';
import { TradeForm } from '../../../components/trade-form';

export default function NewTradePage() {
  return (
    <main className="shell">
      <DemoBanner />
      <Topbar active="trades" />
      <section className="trades-heading">
        <div>
          <p className="eyebrow">New trade</p>
          <h1>Log a trade for evaluation</h1>
        </div>
      </section>
      <TradeForm />
    </main>
  );
}
