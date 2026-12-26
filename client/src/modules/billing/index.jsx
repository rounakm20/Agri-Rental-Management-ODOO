import { ReceiptText } from 'lucide-react';
import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <Page title="Billing">
      <Card>
        <Empty
          title="Billing module"
          text="This screen will be replaced by Part 2."
        />
      </Card>
    </Page>
  );
}

export default {
  nav: [{ to: '/app/bills', label: 'Billing', icon: ReceiptText, roles: ['owner', 'staff'] }],
  routes: [{ path: '/app/bills', element: <Placeholder />, roles: ['owner', 'staff'] }],
};
