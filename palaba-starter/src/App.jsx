import { Routes, Route } from 'react-router-dom'

import AppLayout from './components/AppLayout.jsx'
import { RequireAuth, RequireRider } from './components/AuthProvider.jsx'

import Login from './pages/Login.jsx'
import SignUp from './pages/SignUp.jsx'
import ChangePassword from './pages/ChangePassword.jsx'
import Dashboard from './pages/Dashboard.jsx'
import NewOrder from './pages/NewOrder.jsx'
import OrderCreated from './pages/OrderCreated.jsx'
import OrderDetails from './pages/OrderDetails.jsx'
import Orders from './pages/Orders.jsx'
import Customers from './pages/Customers.jsx'
import Reports from './pages/Reports.jsx'
import Payments from './pages/Payments.jsx'
import Settings from './pages/Settings.jsx'
import NotFound from './pages/NotFound.jsx'

import RiderLogin from './pages/rider/RiderLogin.jsx'
import TodaysTrips from './pages/rider/TodaysTrips.jsx'
import Pickup from './pages/rider/Pickup.jsx'
import Delivery from './pages/rider/Delivery.jsx'
import PickupNotDone from './pages/rider/PickupNotDone.jsx'
import RiderDone from './pages/rider/RiderDone.jsx'
import RiderAccount from './pages/rider/RiderAccount.jsx'

import Tracking from './pages/track/Tracking.jsx'
import ForgotPassword from './pages/ForgotPassword.jsx'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/change-password" element={<ChangePassword app="staff" />} />

      {/* Staff and owner: signed in, inside the sidebar layout */}
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/new" element={<NewOrder />} />
        <Route path="/orders/:id" element={<OrderDetails />} />
        <Route path="/orders/:id/created" element={<OrderCreated />} />
        <Route path="/customers" element={<Customers />} />

        {/* Owner only */}
        <Route path="/payments" element={<Payments />} />
        <Route path="/reports" element={<RequireAuth ownerOnly><Reports /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth ownerOnly><Settings /></RequireAuth>} />
      </Route>

      {/* Rider (phone) */}
      <Route path="/rider/login" element={<RiderLogin />} />
      <Route path="/rider/change-password" element={<ChangePassword app="rider" />} />
      <Route path="/rider" element={<RequireRider><TodaysTrips /></RequireRider>} />
      <Route path="/rider/done" element={<RequireRider><RiderDone /></RequireRider>} />
      <Route path="/rider/account" element={<RequireRider><RiderAccount /></RequireRider>} />
      <Route path="/rider/pickup/:id" element={<RequireRider><Pickup /></RequireRider>} />
      <Route path="/rider/pickup/:id/not-done" element={<RequireRider><PickupNotDone trip="pickup" /></RequireRider>} />
      <Route path="/rider/delivery/:id" element={<RequireRider><Delivery /></RequireRider>} />
      <Route path="/rider/delivery/:id/not-done" element={<RequireRider><PickupNotDone trip="delivery" /></RequireRider>} />

      {/* Customer tracking (no login) */}
      <Route path="/t/:code" element={<Tracking />} />

      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
