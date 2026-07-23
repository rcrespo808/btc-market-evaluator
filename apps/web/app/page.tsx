import { Dashboard } from '../components/dashboard';
import { loadEvaluation } from '../lib/evaluation';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  return <Dashboard evaluation={await loadEvaluation()} />;
}
