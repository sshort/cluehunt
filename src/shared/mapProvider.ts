// The map behind checkpoint locations: tiles for streets and satellite, and place search. With a MapTiler
// key (VITE_MAPTILER_KEY at build time) MapTiler serves all three; without one, OpenStreetMap's streets,
// Esri's World Imagery and OpenStreetMap's Nominatim search, which are free for light use like this.

export interface TileSource { url: string; attribution: string; maxZoom: number }
export interface PlaceHit { name: string; lat: number; lng: number }

const key = (import.meta.env.VITE_MAPTILER_KEY as string | undefined)?.trim();

export const MAP_PROVIDER: { name: string; streets: TileSource; satellite: TileSource; search: (q: string) => Promise<PlaceHit[]> } = key
  ? {
    name: 'MapTiler',
    streets: { url: `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${key}`, attribution: '<a href="https://www.maptiler.com/copyright/">© MapTiler</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>', maxZoom: 20 },
    satellite: { url: `https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=${key}`, attribution: '<a href="https://www.maptiler.com/copyright/">© MapTiler</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>', maxZoom: 20 },
    search: async (q) => {
      const r = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${key}&limit=6`);
      if (!r.ok) throw new Error('Search isn’t working right now.');
      const d = await r.json() as { features: { place_name: string; center: [number, number] }[] };
      return d.features.map((f) => ({ name: f.place_name, lat: f.center[1], lng: f.center[0] }));
    },
  }
  : {
    name: 'OpenStreetMap',
    streets: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>', maxZoom: 19 },
    satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: 'Imagery © Esri, Maxar, Earthstar Geographics', maxZoom: 19 },
    search: async (q) => {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`, { headers: { 'Accept-Language': navigator.language } });
      if (!r.ok) throw new Error('Search isn’t working right now.');
      const d = await r.json() as { display_name: string; lat: string; lon: string }[];
      return d.map((x) => ({ name: x.display_name, lat: +x.lat, lng: +x.lon }));
    },
  };
