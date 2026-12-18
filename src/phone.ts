import "./phone.css";
import googleIcon from "./google-calculator.png";
import appleIcon from "./apple-calculator.png";

/** Shows app recommendations only on Android phones and iPhones. */
export function showPhoneRecommendations(): boolean {
	const ua = navigator.userAgent;
	const platform = /iPhone|iPod/i.test(ua)
		? "ios"
		: /Android/i.test(ua) && /Mobile/i.test(ua)
			? "android"
			: null;
	if (!platform || new URLSearchParams(location.search).get("browser") === "1")
		return false;

	const existing = document.querySelector<HTMLElement>("body > main");
	if (existing) existing.hidden = true;
	const page = document.createElement("main");
	page.className = "phone-page";
	const apps = [
		{
			id: "android",
			name: "Für Android",
			icon: googleIcon,
			store: "Google Play",
			url: "https://play.google.com/store/apps/details?id=com.google.android.calculator",
		},
		{
			id: "ios",
			name: "Für iOs",
			icon: appleIcon,
			store: "App Store",
			url: "https://apps.apple.com/de/app/rechner/id1069511488",
		},
	].sort((a, b) => Number(b.id === platform) - Number(a.id === platform));
	page.innerHTML = `
    <div class="phone-brand"><img src="./icon.svg" width="42" height="42" alt=""><span>Kalkül</span></div>
    <div class="phone-content">
      <span class="phone-eyebrow">HINWEIS</span>
      <h1>Kalkül ist für größere Bildschirme gemacht</h1>
      <p class="phone-intro">Auf dem Smartphone wird es schnell eng. Für schnelle Rechnungen bist du mit der vorinstallierten Rechner-App deines Geräts besser bedient.</p>
      <div class="phone-apps">${apps
				.map(
					(app) => `
        <a class="phone-app${app.id === platform ? " phone-app-featured" : ""}" href="${app.url}">
          <img class="phone-app-icon" src="${app.icon}" alt="" width="48" height="48">
          <span class="phone-app-copy"><strong>${app.name}</strong><span>${app.store}</span></span>
          <span class="phone-arrow" aria-hidden="true">↗</span>
        </a>`,
				)
				.join("")}</div>
      <a class="phone-continue" href="?browser=1">Kalkül im Browser öffnen <span aria-hidden="true">→</span></a>
    </div>`;
	document.body.append(page);
	return true;
}
