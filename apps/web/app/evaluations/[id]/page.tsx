import { Dashboard } from '../../../components/dashboard';
import { loadEvaluation } from '../../../lib/evaluation';

export const dynamic = 'force-dynamic';

export default async function EvaluationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Dashboard evaluation={await loadEvaluation(id)} frozen />;
}
