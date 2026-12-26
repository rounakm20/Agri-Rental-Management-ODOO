import { BarChart3 } from 'lucide-react';
import { Insights } from './Insights.jsx';

export default {
  nav: [{ to: '/app/insights', label: 'Insights', icon: BarChart3, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/insights', element: <Insights />, roles: ['owner', 'staff'] }],
};
