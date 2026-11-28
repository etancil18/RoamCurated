/* eslint-disable @typescript-eslint/no-explicit-any */

declare module 'lrm-mapbox' {
  import type { Routing } from 'leaflet-routing-machine'

  const mapbox: Routing.RouterConstructor

  export default mapbox
}
