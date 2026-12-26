import { Receipt } from 'lucide-react';
import { Bills } from './Bills.jsx';

export default {
  nav: [{ to: '/app/bills', label: 'Bills', icon: Receipt, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/bills', element: <Bills />, roles: ['owner', 'staff'] }],
};
