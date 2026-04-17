const GOOGLE_MAPS_KEY = process.env.GOOGLE_MAPS_API_KEY || '';

export interface RouteOption {
  summary: string;
  duration: string;
  durationMinutes: number;
  distance: string;
  trafficDelay: string;
}

export async function getRouteOptions(
  origin: string,
  destination: string
): Promise<RouteOption[]> {
  if (!GOOGLE_MAPS_KEY) {
    return getMockRoutes(origin, destination);
  }

  try {
    const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&alternatives=true&departure_time=now&key=${GOOGLE_MAPS_KEY}`;
    const res = await fetch(url);
    const data = (await res.json()) as {
      status: string;
      routes?: Array<{
        summary: string;
        legs: Array<{
          duration: { value: number; text: string };
          duration_in_traffic?: { value: number; text: string };
          distance: { text: string };
        }>;
      }>;
    };

    if (data.status !== 'OK' || !data.routes) {
      return getMockRoutes(origin, destination);
    }

    return data.routes.map((route) => {
      const leg = route.legs[0];
      const normalDuration = leg.duration.value;
      const trafficDuration = leg.duration_in_traffic?.value || normalDuration;
      const delay = Math.round((trafficDuration - normalDuration) / 60);

      return {
        summary: route.summary,
        duration: leg.duration_in_traffic?.text || leg.duration.text,
        durationMinutes: Math.round(trafficDuration / 60),
        distance: leg.distance.text,
        trafficDelay: delay > 0 ? `+${delay} min delay` : 'No delay',
      };
    });
  } catch (err: any) {
    console.error('[Maps] API error:', err.message);
    return getMockRoutes(origin, destination);
  }
}

function getMockRoutes(origin: string, destination: string): RouteOption[] {
  return [
    {
      summary: 'I-101 S',
      duration: '42 min',
      durationMinutes: 42,
      distance: '18.3 mi',
      trafficDelay: '+12 min delay',
    },
    {
      summary: 'El Camino Real',
      duration: '30 min',
      durationMinutes: 30,
      distance: '14.7 mi',
      trafficDelay: 'No delay',
    },
  ];
}

export function getRouteContext(routes: RouteOption[]): string {
  if (routes.length === 0) return 'No route information available.';

  const best = routes.reduce((a, b) => a.durationMinutes < b.durationMinutes ? a : b);
  const worst = routes.reduce((a, b) => a.durationMinutes > b.durationMinutes ? a : b);

  if (routes.length === 1) {
    return `Route via ${best.summary}: ${best.duration} (${best.distance}). ${best.trafficDelay}.`;
  }

  const savings = worst.durationMinutes - best.durationMinutes;
  return `Best route: ${best.summary} (${best.duration}, ${best.distance}). Saves ${savings} min vs ${worst.summary} (${worst.trafficDelay}).`;
}
