import { MessageSquare, Phone } from 'lucide-react';
import { Messages } from './Messages.jsx';
import { Tickets } from './Tickets.jsx';

export default {
  nav: [
    { to: '/app/tickets', label: 'Tickets', icon: Phone, roles: ['owner', 'staff'] },
    { to: '/app/messages', label: 'Messages', icon: MessageSquare, roles: ['owner', 'staff'] },
  ],
  routes: [
    { path: '/app/tickets', element: <Tickets />, roles: ['owner', 'staff'] },
    { path: '/app/messages', element: <Messages />, roles: ['owner', 'staff'] },
  ],
};
