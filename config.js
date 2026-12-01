// Pit Stop settings.
// Leave these blank and the app saves spots and ratings on this phone only.
// Paste your Supabase project URL and anon (public) key to share them with everyone.
// Supabase dashboard -> Project Settings -> API.
window.PITSTOP_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  // Optional: a Google Maps JavaScript API key. Blank = free OpenStreetMap map.
  // Google Cloud console -> APIs & Services -> Credentials. Restrict it to your site's address.
  GOOGLE_MAPS_KEY: "AIzaSyDfIP4Ge71SGr8cP0HROuCzpQL5rpKVjZ0",
  // Used on the monthly Top 10 pages.
  SITE_URL: "https://brvliltoaster.github.io/PitStop/",
  CITY: "Vancouver",
  // Where the map opens before GPS kicks in (downtown Vancouver).
  START: { lat: 49.2827, lng: -123.1207, zoom: 14 }
};
