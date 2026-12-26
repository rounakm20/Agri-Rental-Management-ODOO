import { Wrench } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Tools">
      <Card>
        <Empty
          title="Tools module"
          text="This screen will be replaced by Part 2."
        />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/tools', label: 'Tools', icon: Wrench, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/tools', element: <Placeholder />, roles: ['owner', 'staff'] }],
};
