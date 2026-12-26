import { Bill } from './Bill.jsx';
import { Landing } from './Landing.jsx';
import { Login } from './Login.jsx';
import { MyBookings } from './MyBookings.jsx';
import { Rent } from './Rent.jsx';
import { Signup } from './Signup.jsx';
import { Track } from './Track.jsx';

export default {
  nav: [],
  routes: [
    { path: '/', element: <Landing /> },
    { path: '/rent', element: <Rent /> },
    { path: '/track/:token', element: <Track /> },
    { path: '/bill/:token', element: <Bill /> },
    { path: '/login', element: <Login /> },
    { path: '/signup', element: <Signup /> },
    { path: '/my-bookings', element: <MyBookings />, roles: ['farmer'], ownLayout: true },
  ],
};
