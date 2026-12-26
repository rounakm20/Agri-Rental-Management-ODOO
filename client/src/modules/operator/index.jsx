import { Briefcase } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="My Jobs">
      <Card>
        <Empty title="Operator jobs" text="Operator module is being built." />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/my-jobs', label: 'My Jobs', icon: Briefcase, roles: ['operator'] }],
  routes: [{ path: '/app/my-jobs', element: <Placeholder />, roles: ['operator'] }],
};
