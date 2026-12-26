import { Phone } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Tickets">
      <Card>
        <Empty
          title="CRM module"
          text="This screen will be replaced by Part 2."
        />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/tickets', label: 'Tickets', icon: Phone, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/tickets', element: <Placeholder />, roles: ['owner', 'staff'] }],
};
