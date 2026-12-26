import { Settings } from 'lucide-react';
import { SettingsPage } from './SettingsPage.jsx';

export default {
  nav: [{ to: '/app/settings', label: 'Settings', icon: Settings, roles: ['owner'] }],
  routes: [{ path: '/app/settings', element: <SettingsPage />, roles: ['owner'] }],
};
