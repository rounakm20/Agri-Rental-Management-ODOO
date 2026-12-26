import { ClipboardList } from 'lucide-react';
import { Bookings } from './Bookings.jsx';

export default {
  nav: [{ to: '/app/bookings', label: 'Bookings', icon: ClipboardList, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/bookings', element: <Bookings />, roles: ['owner', 'staff'] }],
};
