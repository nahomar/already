const OPENWEATHER_API_KEY = process.env.OPENWEATHER_API_KEY || '';
const DEFAULT_LAT = 37.7749;  // San Francisco
const DEFAULT_LON = -122.4194;

export interface WeatherForecast {
  current: {
    temp: number;
    feelsLike: number;
    humidity: number;
    description: string;
    icon: string;
  };
  hourly: {
    time: string;
    temp: number;
    description: string;
    rainChance: number;
  }[];
  alerts: string[];
}

export async function getWeatherForecast(
  lat: number = DEFAULT_LAT,
  lon: number = DEFAULT_LON
): Promise<WeatherForecast | null> {
  if (!OPENWEATHER_API_KEY) {
    // Return mock weather for demo
    return getMockWeather();
  }

  try {
    const url = `https://api.openweathermap.org/data/3.0/onecall?lat=${lat}&lon=${lon}&units=imperial&appid=${OPENWEATHER_API_KEY}`;
    const res = await fetch(url);
    const data = (await res.json()) as {
      current: {
        temp: number;
        feels_like: number;
        humidity: number;
        weather: Array<{ description: string; icon: string }>;
      };
      hourly: Array<{
        dt: number;
        temp: number;
        weather: Array<{ description: string }>;
        pop?: number;
      }>;
      alerts?: Array<{ event: string }>;
    };

    return {
      current: {
        temp: Math.round(data.current.temp),
        feelsLike: Math.round(data.current.feels_like),
        humidity: data.current.humidity,
        description: data.current.weather[0]?.description || '',
        icon: mapWeatherIcon(data.current.weather[0]?.icon || ''),
      },
      hourly: data.hourly.slice(0, 12).map((h) => ({
        time: new Date(h.dt * 1000).toLocaleTimeString('en-US', { hour: 'numeric', hour12: true }),
        temp: Math.round(h.temp),
        description: h.weather[0]?.description || '',
        rainChance: Math.round((h.pop || 0) * 100),
      })),
      alerts: (data.alerts || []).map((a) => a.event),
    };
  } catch (err: any) {
    console.error('[Weather] API error:', err.message);
    return getMockWeather();
  }
}

function getMockWeather(): WeatherForecast {
  return {
    current: {
      temp: 52,
      feelsLike: 48,
      humidity: 78,
      description: 'light rain',
      icon: '🌧',
    },
    hourly: [
      { time: '6 AM', temp: 50, description: 'rain', rainChance: 85 },
      { time: '7 AM', temp: 52, description: 'rain', rainChance: 70 },
      { time: '8 AM', temp: 54, description: 'cloudy', rainChance: 30 },
      { time: '9 AM', temp: 56, description: 'partly cloudy', rainChance: 15 },
      { time: '10 AM', temp: 58, description: 'partly cloudy', rainChance: 10 },
      { time: '11 AM', temp: 60, description: 'sunny', rainChance: 5 },
    ],
    alerts: [],
  };
}

function mapWeatherIcon(iconCode: string): string {
  const map: Record<string, string> = {
    '01d': '☀️', '01n': '🌙', '02d': '⛅', '02n': '⛅',
    '03d': '☁️', '03n': '☁️', '04d': '☁️', '04n': '☁️',
    '09d': '🌧', '09n': '🌧', '10d': '🌦', '10n': '🌧',
    '11d': '⛈', '11n': '⛈', '13d': '🌨', '13n': '🌨',
    '50d': '🌫', '50n': '🌫',
  };
  return map[iconCode] || '🌤';
}

export function getWeatherContext(forecast: WeatherForecast): string {
  const rainHours = forecast.hourly.filter(h => h.rainChance > 50);
  const rainStr = rainHours.length > 0
    ? `Rain expected: ${rainHours.map(h => `${h.time} (${h.rainChance}%)`).join(', ')}`
    : 'No rain expected.';

  return `Weather: ${forecast.current.temp}°F, ${forecast.current.description}. ${rainStr}`;
}
