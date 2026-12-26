import { LayoutDashboard } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Dashboard">
      <Card>
        <Empty
          title="Dashboard module"
          text="This screen will be replaced by Part 2."
        />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['owner'] }],
  routes: [{ path: '/app/dashboard', element: <Placeholder />, roles: ['owner'] }],
};
