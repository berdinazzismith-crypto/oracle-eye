// News Calendar fetcher – Forex Factory free API
// Filtra High impact events dentro de ±5 min

export type NewsEvent = {
  title: string;
  country: string;
  impact: string;
  date: string;
  time: string;
  forecast: string;
  previous: string;
};

let cachedEvents: NewsEvent[] = [];
let lastFetch = 0;

export async function fetchHighImpactNews(): Promise<NewsEvent[]> {
  const now = Date.now();
  if (now - lastFetch < 30 * 60 * 1000 && cachedEvents.length > 0) {
    return cachedEvents;
  }

  try {
    const res = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json');
    if (!res.ok) return cachedEvents;
    const data: NewsEvent[] = await res.json();
    cachedEvents = data.filter(e => e.impact === 'High');
    lastFetch = now;
    return cachedEvents;
  } catch {
    return cachedEvents;
  }
}

export function isNearHighImpactNews(events: NewsEvent[], toleranceMin = 5): boolean {
  const now = new Date();
  return events.some(e => {
    try {
      const eventDate = new Date(`${e.date} ${e.time}`);
      const diff = Math.abs(now.getTime() - eventDate.getTime()) / 60000;
      return diff <= toleranceMin;
    } catch {
      return false;
    }
  });
}
