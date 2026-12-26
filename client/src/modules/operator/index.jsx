import { Briefcase } from 'lucide-react';
import { JobDetail } from './JobDetail.jsx';
import { MyJobs } from './MyJobs.jsx';

export default {
  nav: [{ to: '/app/my-jobs', label: 'My Jobs', icon: Briefcase, roles: ['operator'] }],
  routes: [
    { path: '/app/my-jobs', element: <MyJobs />, roles: ['operator'] },
    { path: '/app/my-jobs/:id', element: <JobDetail />, roles: ['operator'] },
  ],
};
