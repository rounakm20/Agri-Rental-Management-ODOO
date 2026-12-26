import { Card, Empty, Page } from '../../components/index.js';

function Placeholder() {
  return (
    <div className="min-h-screen bg-page p-6">
      <div className="mx-auto max-w-2xl">
        <Page title="Dharti Agri Rentals">
          <Card>
            <Empty title="Public site" text="Public pages are being built." />
          </Card>
        </Page>
      </div>
    </div>
  );
}

export default {
  nav: [],
  routes: [
    { path: '/', element: <Placeholder /> },
    { path: '/login', element: <Placeholder /> },
  ],
};
