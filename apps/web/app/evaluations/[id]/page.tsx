import { Dashboard } from '../../../components/dashboard';
import { loadEvaluation, loadRecentChanges } from '../../../lib/evaluation';
import { loadDataQuality, loadHealth } from '../../../lib/health';

export const dynamic = 'force-dynamic';

export default async function EvaluationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [evaluation, health, dataQuality, recentChanges] = await Promise.all([
    loadEvaluation(id),
    loadHealth(),
    loadDataQuality(),
    loadRecentChanges(),
  ]);
  return (
    <Dashboard
      evaluation={evaluation}
      health={health}
      dataQuality={dataQuality}
      recentChanges={recentChanges}
      frozen
    />
  );
}
