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
    const res = await fetch('https://api.allorigins.win/raw?url=' + encodeURIComponent('https://nfs.faireconomy.media/ff_calendar_thisweek.json'), {
      method: 'GET',
      mode: 'cors',
      headers: {
        'Accept': 'application/json',
      }
    });
    if (!res.ok) throw new Error('Falha na resposta do servidor');
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Formato de dados inválido');
    cachedEvents = data.filter((e: NewsEvent) => e.impact === 'High');
    lastFetch = now;
    return cachedEvents;
  } catch (err) {
    console.warn('Erro ao buscar notícias (CORS ou Conexão):', err);
    return cachedEvents; // Retorna cache ou vazio se falhar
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
