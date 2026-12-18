export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;

  const url = `${import.meta.env.BASE_URL}sw.js`;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(url).catch((error: unknown) => {
      console.warn("Service worker registration failed:", error);
    });
  });
}
