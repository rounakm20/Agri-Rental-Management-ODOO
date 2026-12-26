import { CalendarDays } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Schedule">
      <Card>
        <Empty
          title="Schedule module"
          text="This screen will be replaced by Part 2."
        />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/schedule', label: 'Schedule', icon: CalendarDays, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/schedule', element: <Placeholder />, roles: ['owner', 'staff'] }],
};
