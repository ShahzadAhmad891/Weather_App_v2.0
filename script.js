/* =========================
   weather app — improved
   ========================= */

/* API key (keep safe) */
const API_KEY = `36b6e4d4100fb9d7bc4ee66a404de4e1`;

/* DOM refs */
const cityInput = document.querySelector("#cityInput");
const searchBtn = document.querySelector("#searchBtn");
const errorDiv = document.querySelector("#error");
const weatherInfoDiv = document.querySelector("#weatherInfo");
const cityName = document.querySelector("#cityName");
const condition = document.querySelector("#condition");
const temperature = document.querySelector("#temperature");
const windSpeed = document.querySelector("#windSpeed");
const humidity = document.querySelector("#humidity");
const localTime = document.querySelector("#localTime");

/* local helpers */
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache per city
let clockInterval = null;
let pendingController = null;

/* debounce so users can't spam requests quickly */
let debounceTimer = null;
const DEBOUNCE_MS = 300;

/* attach events */
searchBtn.addEventListener("click", () => debounceFetch());
cityInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") debounceFetch();
});

/* debounce wrapper */
function debounceFetch() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(fetchWeather, DEBOUNCE_MS);
}

/* show / hide helpers */
function showError(msg) {
  // prefer using animated UI if available
  if (window._animatedUI && typeof window._animatedUI.showError === "function") {
    window._animatedUI.showError(msg);
  } else {
    errorDiv.textContent = msg;
    errorDiv.style.display = "block";
    setTimeout(() => (errorDiv.style.display = "none"), 4000);
  }
  // hide weather when error occurs
  weatherInfoDiv.classList.add("hidden");
}

/* showLoading state for button */
function setLoading(isLoading) {
  if (isLoading) {
    searchBtn.disabled = true;
    searchBtn.dataset.orig = searchBtn.innerHTML;
    searchBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
  } else {
    searchBtn.disabled = false;
    if (searchBtn.dataset.orig) {
      searchBtn.innerHTML = searchBtn.dataset.orig;
      delete searchBtn.dataset.orig;
    }
  }
}

/* cache helpers */
function cacheKey(city) {
  return `weather_cache_${city.toLowerCase()}`;
}
function writeCache(city, data) {
  const payload = { ts: Date.now(), data };
  try { localStorage.setItem(cacheKey(city), JSON.stringify(payload)); } catch (e) {}
}
function readCache(city) {
  try {
    const raw = localStorage.getItem(cacheKey(city));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.ts < CACHE_TTL_MS) return parsed.data;
    // stale
    localStorage.removeItem(cacheKey(city));
  } catch (e) {}
  return null;
}

/* fetch with timeout using AbortController */
async function safeFetch(url, timeout = 8000) {
  if (pendingController) {
    try { pendingController.abort(); } catch (e) {}
    pendingController = null;
  }
  const controller = new AbortController();
  pendingController = controller;
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(id);
    pendingController = null;
    return resp;
  } catch (err) {
    clearTimeout(id);
    pendingController = null;
    throw err;
  }
}

/* main: fetchWeather */
async function fetchWeather() {
  const city = cityInput.value.trim();
  if (!city) {
    showError("Please enter a city name.");
    return;
  }

  // check cache first
  const cached = readCache(city);
  if (cached) {
    displayWeather(cached, { fromCache: true });
    return;
  }

  setLoading(true);
  const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=metric`;

  try {
    const response = await safeFetch(url, 9000);
    if (!response) throw new Error("No response");
    if (!response.ok) {
      // parse common errors
      let errMsg = "City not found";
      try {
        const j = await response.json();
        if (j && j.message) errMsg = j.message;
      } catch (e) {}
      throw new Error(errMsg);
    }
    const data = await response.json();
    // cache and display
    writeCache(city, data);
    displayWeather(data, { fromCache: false });
  } catch (err) {
    if (err.name === "AbortError") {
      showError("Request timed out. Please try again.");
    } else {
      showError(err.message || "Unable to fetch weather.");
    }
  } finally {
    setLoading(false);
  }
}

/* helper to map description -> icon/color (kept and improved) */
function mapWeatherIcon(desc) {
  desc = (desc || "").toLowerCase();
  const mapping = [
    { match: /clear/, icon: "fa-solid fa-sun", color: "#f4c542" },
    { match: /cloud/, icon: "fa-solid fa-cloud", color: "#9aa4b2" },
    { match: /rain|shower|showers/, icon: "fa-solid fa-cloud-showers-heavy", color: "#1e81b0" },
    { match: /thunder|storm/, icon: "fa-solid fa-cloud-bolt", color: "#f4b400" },
    { match: /drizzle/, icon: "fa-solid fa-cloud-rain", color: "#00aaff" },
    { match: /snow/, icon: "fa-solid fa-snowflake", color: "#a8e6ff" },
    { match: /mist|fog|haze|smog/, icon: "fa-solid fa-smog", color: "#cfcfcf" },
    { match: /dust|sand/, icon: "fa-solid fa-wind", color: "#c2a476" }
  ];
  for (const m of mapping) {
    if (m.match.test(desc)) return { icon: m.icon, color: m.color };
  }
  return { icon: "fa-solid fa-cloud", color: "#6b7075" };
}

/* displayWeather: update DOM and start live clock */
function displayWeather(data, opts = {}) {
  errorDiv.style.display = "none";
  if (!data) {
    showError("No data to display");
    return;
  }

  // city & description
  cityName.textContent = `${data.name}${data.sys && data.sys.country ? ", " + data.sys.country : ""}`;
  const rawDesc = data.weather && data.weather[0] && data.weather[0].description ? data.weather[0].description : "";
  const weatherCondition = rawDesc.charAt(0).toUpperCase() + rawDesc.slice(1);

  const { icon, color } = mapWeatherIcon(rawDesc);
  condition.innerHTML = `<i class="${icon}" style="color:${color};" aria-hidden="true"></i> ${weatherCondition}`;

  // numeric values (safely extract with fallback)
  const tempVal = (data.main && typeof data.main.temp === "number") ? data.main.temp : NaN;
  const humVal = (data.main && typeof data.main.humidity === "number") ? data.main.humidity : "--";
  const windMs = (data.wind && typeof data.wind.speed === "number") ? data.wind.speed : 0;

  // temperature: one decimal
  temperature.textContent = Number.isFinite(tempVal) ? (Math.round(tempVal * 10) / 10) : "--";

  // wind: convert m/s to km/h and round
  const windKmh = Math.round((windMs * 3.6) * 10) / 10;
  windSpeed.textContent = windKmh;

  humidity.textContent = humVal;

  /* Local time: use timezone offset from API (in seconds) */
  const tzSeconds = typeof data.timezone === "number" ? data.timezone : null;
  if (tzSeconds !== null) {
    // expose to animated UI if present (it uses timezoneOffsetSeconds)
    if (window._animatedUI) window._animatedUI.timezoneOffsetSeconds = tzSeconds;
  }

  // reveal UI with animations (if available)
  if (window._animatedUI && typeof window._animatedUI.revealWeather === "function") {
    window._animatedUI.revealWeather();
  } else {
    weatherInfoDiv.classList.remove("hidden");
  }

  // Manage live clock: clear old interval
  if (clockInterval) {
    clearInterval(clockInterval);
    clockInterval = null;
  }

  function updateCityTime() {
    try {
      const now = new Date();
      // now UTC in ms
      const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
      const cityMs = tzSeconds !== null ? utcMs + tzSeconds * 1000 : utcMs;
      const cityDate = new Date(cityMs);

      const options = {
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
      };
      localTime.textContent = `Local Time in ${data.name}: ${cityDate.toLocaleString([], options)}`;
    } catch (e) {
      localTime.textContent = "";
    }
  }

  // initial + start interval for live clock
  updateCityTime();
  clockInterval = setInterval(updateCityTime, 1000);
}

/* OPTIONAL: try to prefill with a previously searched city from localStorage */
(function prefill() {
  try {
    const last = localStorage.getItem("weather_last_city");
    if (last) cityInput.value = last;
  } catch (e) {}
})();

/* remember last successful city on display */
const originalDisplayWeather = displayWeather;
displayWeather = function (data, opts) {
  originalDisplayWeather(data, opts);
  try {
    if (data && data.name) localStorage.setItem("weather_last_city", data.name);
  } catch (e) {}
};
