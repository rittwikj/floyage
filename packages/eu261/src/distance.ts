// Approximate great-circle distances between major airport pairs (km)
// Used for EU261 compensation tier calculation
// Full production version should use a haversine formula with lat/lng data

const AIRPORT_COORDS: Record<string, [number, number]> = {
  // North America
  JFK: [40.6413, -73.7781], LGA: [40.7769, -73.8740], EWR: [40.6895, -74.1745],
  ORD: [41.9742, -87.9073], LAX: [33.9425, -118.4081], SFO: [37.6213, -122.3790],
  MIA: [25.7959, -80.2870], BOS: [42.3656, -71.0096], SEA: [47.4502, -122.3088],
  DFW: [32.8998, -97.0403], ATL: [33.6407, -84.4277], DEN: [39.8561, -104.6737],
  // Europe
  LHR: [51.4700, -0.4543], LGW: [51.1537, -0.1821], CDG: [49.0097, 2.5479],
  FRA: [50.0333, 8.5706], AMS: [52.3086, 4.7639], MAD: [40.4936, -3.5668],
  BCN: [41.2971, 2.0785], FCO: [41.8003, 12.2389], MUC: [48.3537, 11.7750],
  ZRH: [47.4647, 8.5492], BRU: [50.9014, 4.4844], VIE: [48.1103, 16.5697],
  CPH: [55.6181, 12.6561], OSL: [60.1939, 11.1004], ARN: [59.6519, 17.9186],
  HEL: [60.3172, 24.9633], LIS: [38.7742, -9.1342], ATH: [37.9364, 23.9445],
  DUB: [53.4213, -6.2701],
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function distanceBetween(origin: string, destination: string): number {
  const o = AIRPORT_COORDS[origin.toUpperCase()]
  const d = AIRPORT_COORDS[destination.toUpperCase()]
  if (!o || !d) return 2000 // default mid-range if unknown
  return Math.round(haversine(o[0], o[1], d[0], d[1]))
}
