/** Google Analytics measurement ID (shared by gtag loader + config). */
export const GA_MEASUREMENT_ID = "G-SWFWLYLBTD";

declare global {
  interface Window {
    dataLayer: object[];
    gtag: (...args: unknown[]) => void;
  }
}

let initialized = false;

/** Install dataLayer / gtag and start loading gtag.js as early as possible. */
export function initGoogleAnalytics(): void {
  if (initialized) {
    return;
  }
  initialized = true;

  window.dataLayer = window.dataLayer ?? [];
  // gtag.js expects the Arguments object pushed onto dataLayer (not a rest array).
  window.gtag = function gtag(): void {
    window.dataLayer.push(arguments);
  };

  window.gtag("js", new Date());
  window.gtag("config", GA_MEASUREMENT_ID);

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(script);
}

/** Update GA4 config with the durable anonymous user id (after IndexedDB resolve). */
export function configureGaUserId(userId: string): void {
  if (typeof window.gtag !== "function") {
    return;
  }
  window.gtag("config", GA_MEASUREMENT_ID, { user_id: userId });
}

initGoogleAnalytics();
