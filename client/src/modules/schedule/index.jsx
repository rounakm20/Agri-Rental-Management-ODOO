import { CalendarDays } from 'lucide-react';
import { Schedule } from './Schedule.jsx';

export default {
  nav: [{ to: '/app/schedule', label: 'Schedule', icon: CalendarDays, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/schedule', element: <Schedule />, roles: ['owner', 'staff'] }],
};
