import { Navigate, useLocation } from 'react-router-dom'

// Old rider log in address: everyone now uses one log in at /login, which
// sends each person to their own screens by role. Kept so old links work.
export default function RiderLogin() {
  const location = useLocation()
  return <Navigate to="/login" replace state={location.state} />
}
