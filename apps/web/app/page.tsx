import { Dashboard } from '../components/dashboard';
import { loadEvaluation, loadRecentChanges } from '../lib/evaluation';
import { loadDataQuality, loadHealth } from '../lib/health';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const [evaluation, health, dataQuality, recentChanges] = await Promise.all([
    loadEvaluation(),
    loadHealth(),
    loadDataQuality(),
    loadRecentChanges(),
  ]);
  return (
    <Dashboard evaluation={evaluation} health={health} dataQuality={dataQuality} recentChanges={recentChanges} />
  );
}
