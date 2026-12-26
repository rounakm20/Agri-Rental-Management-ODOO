import { Bill } from './Bill.jsx';
import { Landing } from './Landing.jsx';
import { Login } from './Login.jsx';
import { Rent } from './Rent.jsx';
import { Track } from './Track.jsx';

export default {
  nav: [],
  routes: [
    { path: '/', element: <Landing /> },
    { path: '/rent', element: <Rent /> },
    { path: '/track/:token', element: <Track /> },
    { path: '/bill/:token', element: <Bill /> },
    { path: '/login', element: <Login /> },
  ],
};
