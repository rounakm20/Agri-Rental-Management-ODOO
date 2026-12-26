import { ClipboardList } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Bookings">
      <Card>
        <Empty
          title="Bookings module"
          text="This screen will be replaced by Part 2."
        />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/bookings', label: 'Bookings', icon: ClipboardList, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/bookings', element: <Placeholder />, roles: ['owner', 'staff'] }],
};
