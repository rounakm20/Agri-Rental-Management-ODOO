import { Hammer } from 'lucide-react';
import { Repairs } from './Repairs.jsx';

export default {
  nav: [{ to: '/app/repairs', label: 'Repairs', icon: Hammer, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/repairs', element: <Repairs />, roles: ['owner', 'staff'] }],
};
