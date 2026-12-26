import { Hammer } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Repairs">
      <Card>
        <Empty
          title="Repairs module"
          text="This screen will be replaced by Part 2."
        />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/repairs', label: 'Repairs', icon: Hammer, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/repairs', element: <Placeholder />, roles: ['owner', 'staff'] }],
};
