import { LayoutDashboard } from 'lucide-react';
import { Dashboard } from './Dashboard.jsx';

export default {
  nav: [{ to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['owner'] }],
  routes: [{ path: '/app/dashboard', element: <Dashboard />, roles: ['owner'] }],
};
