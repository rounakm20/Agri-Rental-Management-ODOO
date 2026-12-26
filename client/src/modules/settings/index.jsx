import { Settings } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Settings">
      <Card>
        <Empty title="Settings" text="Settings module is being built." />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/settings', label: 'Settings', icon: Settings, roles: ['owner'] }],
  routes: [{ path: '/app/settings', element: <Placeholder />, roles: ['owner'] }],
};
