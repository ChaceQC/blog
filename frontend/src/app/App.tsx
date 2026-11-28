import { useEffect, useState } from 'react'
import { RouterProvider } from 'react-router-dom'

import { SelectionHighlight } from '../components/SelectionHighlight.tsx'
import { SiteTitle } from '../features/settings/SiteTitle.tsx'
import { router } from './router.tsx'

export default function App() {
  const [routeKey, setRouteKey] = useState(
    () => `${router.state.location.pathname}${router.state.location.search}`,
  )

  useEffect(() => {
    return router.subscribe((state) => {
      setRouteKey(`${state.location.pathname}${state.location.search}`)
    })
  }, [])

  return (
    <>
      <SiteTitle />
      <SelectionHighlight routeKey={routeKey} />
      <RouterProvider router={router} />
    </>
  )
}
