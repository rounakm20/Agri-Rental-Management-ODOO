import { BarChart3 } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Insights">
      <Card>
        <Empty
          title="Insights module"
          text="This screen will be replaced by Part 2."
        />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/insights', label: 'Insights', icon: BarChart3, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/insights', element: <Placeholder />, roles: ['owner', 'staff'] }],
};
