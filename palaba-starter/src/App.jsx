import { useRef } from 'react'
import { Routes, Route, useLocation, Navigate } from 'react-router-dom'

import AppLayout from './components/AppLayout.jsx'
import { RequireAuth, RequireRider } from './components/AuthProvider.jsx'

import Login from './pages/Login.jsx'
import SignUp from './pages/SignUp.jsx'
import Dashboard from './pages/Dashboard.jsx'
import NewOrder from './pages/NewOrder.jsx'
import OrderCreated from './pages/OrderCreated.jsx'
import OrderDetails from './pages/OrderDetails.jsx'
import Orders from './pages/Orders.jsx'
import Customers from './pages/Customers.jsx'
import Inventory from './pages/Inventory.jsx'
import Reports from './pages/Reports.jsx'
import Settings from './pages/Settings.jsx'
import NotFound from './pages/NotFound.jsx'

import RiderLogin from './pages/rider/RiderLogin.jsx'
import TodaysTrips from './pages/rider/TodaysTrips.jsx'
import Pickup from './pages/rider/Pickup.jsx'
import Delivery from './pages/rider/Delivery.jsx'
import PickupNotDone from './pages/rider/PickupNotDone.jsx'
import RiderReport from './pages/rider/RiderDone.jsx'
import RiderDeliveries from './pages/rider/RiderDeliveries.jsx'
import RiderAccount from './pages/rider/RiderAccount.jsx'

import Tracking from './pages/track/Tracking.jsx'
import FindOrder from './pages/track/FindOrder.jsx'
import ForgotPassword from './pages/ForgotPassword.jsx'

export default function App() {
  // New order opens as an overlay ON TOP of the page staff were on: the routes
  // below keep showing that page (or the Dashboard when /orders/new is opened
  // directly), and the overlay is drawn over it.
  const location = useLocation()
  const behind = useRef(null)
  const newOrder = location.pathname === '/orders/new'
  if (!newOrder) behind.current = location
  const pageLocation = newOrder ? (behind.current ?? { pathname: '/', search: '', hash: '', state: null, key: 'behind' }) : location

  return (
    <>
    <Routes location={pageLocation}>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />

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
        <Route path="/orders/:id" element={<OrderDetails />} />
        <Route path="/orders/:id/created" element={<OrderCreated />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/inventory" element={<Inventory />} />

        {/* Owner only */}
        <Route path="/reports" element={<RequireAuth ownerOnly><Reports /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth ownerOnly><Settings /></RequireAuth>} />
      </Route>

      {/* Rider (phone) */}
      <Route path="/rider/login" element={<RiderLogin />} />
      <Route path="/rider" element={<RequireRider><TodaysTrips /></RequireRider>} />
      <Route path="/rider/deliveries" element={<RequireRider><RiderDeliveries /></RequireRider>} />
      <Route path="/rider/report" element={<RequireRider><RiderReport /></RequireRider>} />
      <Route path="/rider/done" element={<Navigate to="/rider/report" replace />} />
      <Route path="/rider/account" element={<RequireRider><RiderAccount /></RequireRider>} />
      <Route path="/rider/pickup/:id" element={<RequireRider><Pickup /></RequireRider>} />
      <Route path="/rider/pickup/:id/not-done" element={<RequireRider><PickupNotDone trip="pickup" /></RequireRider>} />
      <Route path="/rider/delivery/:id" element={<RequireRider><Delivery /></RequireRider>} />
      <Route path="/rider/delivery/:id/not-done" element={<RequireRider><PickupNotDone trip="delivery" /></RequireRider>} />

      {/* Customer tracking (no login) */}
      <Route path="/t/:code" element={<Tracking />} />
      <Route path="/track" element={<FindOrder />} />

      <Route path="*" element={<NotFound />} />
    </Routes>
    {newOrder && (
      <RequireAuth>
        <NewOrder />
      </RequireAuth>
    )}
    </>
  )
}
