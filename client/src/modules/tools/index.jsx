import { Wrench } from 'lucide-react';
import { Tools } from './Tools.jsx';

export default {
  nav: [{ to: '/app/tools', label: 'Tools', icon: Wrench, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/tools', element: <Tools />, roles: ['owner', 'staff'] }],
};
