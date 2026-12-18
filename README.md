# Kalkül

Deutschsprachiger wissenschaftlicher Rechner für moderne Browser. Alle Berechnungen laufen lokal. Zeilen und Einstellungen bleiben im lokalen Browserspeicher. Beim ersten Start stehen drei editierbare Beispiele auf dem Blatt. Der Papierkorb entfernt sie nach Bestätigung.

## Lokal starten

Node.js 26.15.1 LTS verwenden (siehe `.node-version` und `.nvmrc`). Getestet mit npm 12.2.3. Im Projektordner unter Windows oder Linux ausführen.

```sh
npm ci
npm run dev
```

| Befehl | Aufgabe |
| --- | --- |
| `npm test` | Tests für Parser, Rechenlogik, Eingabe und Verlauf |
| `npm run check` | TypeScript, Biome und Tests |
| `npm run build` | Produktions-Build und Prüfung der Dateien und relativen Assetpfade |
| `npm run preview` | Fertigen Build lokal anzeigen |
| `npm run smoke` | Nach dem Build die Seite unter /rechner/ mit fünf Fenstergrößen testen. Benötigt Edge oder den Pfad zu einem Chromium-Browser in `CHROME_PATH`. Screenshots landen unter `work/`. |

## Bedienung

- Enter fügt unter der aktiven Zeile eine Zeile ein. ↑ und ↓ wechseln die Zeile. Strg+Enter dupliziert sie, Strg+Entf entfernt sie. Strg+Z und Strg+Y navigieren durch maximal 100 Änderungen.
- Dezimalzahlen dürfen Komma oder Punkt verwenden. Ausgabe mit Dezimalkomma ohne Gruppierung. Semikolon trennt Argumente, etwa `mean(1,5;2;3)`, `root(3;8)` und `log(8;2)`. Prozent teilt den vorangehenden Wert durch 100.
- `a=5` definiert eine Variable für Folgezeilen. `ans` verwendet das letzte berechnete Ergebnis und überspringt Leerzeilen und Syntaxfehler. `#2` verknüpft Zeile 2. Tippen auf ein früheres Ergebnis fügt die Referenz ein. Einfügen und Löschen nummeriert Referenzen neu. Ein gelöschtes Ziel erscheint als ungültiges `#0`.
- Standard ist GRAD. RAD verwendet Bogenmaß. Im komplexen Modus gilt RAD und die Prozenttaste wird zu `i`. Der Modus lässt sich in den Einstellungen wieder ausschalten.
- Die Eingabe bleibt als Text editierbar, MathML setzt unter anderem Brüche, Potenzen und Wurzeln. Die lineare Ansicht unterdrückt die 2D-Ausgabe für Braillezeilen. Es gibt keine eigene Braille-Übersetzung.
- Die Engine rechnet mit JavaScript-Gleitkommazahlen und complex.js. Ergebnisse sind gerundet, mit bis zu zehn Nachkommastellen bzw. Exponentialschreibweise. Der Bruchschalter nutzt Kettenbrüche zur Näherung. Referenzen verwenden den ungerundeten Wert. Mathematisch nicht definierte oder nicht darstellbare Ergebnisse erscheinen als „undefiniert“.

## Aufbau und Gestaltung

`src/parser.ts` erzeugt einen Syntaxbaum ohne dynamische Codeausführung. `engine.ts` wertet das Blatt von oben nach unten aus. `sheet.ts` verwaltet stabile Zeilen-IDs und den Änderungsverlauf. `main.ts`, `keypad.ts`, `style.css` und `motion.ts` verbinden Bedienung, Darstellung und Animation.

Die Web-Adaption von Android 17 orientiert sich an [Material 3 Expressive](https://developer.android.com/design/ui/wear/guides/get-started/levels-expression). CSS-Variablen definieren Farben und Oberflächen. CSS und Web Animations API übernehmen Formwechsel, Berührungswellen und gedämpfte Federbewegungen. `prefers-reduced-motion` schaltet die Animationen ab. Ein Skript im Dokumentkopf setzt das gespeicherte oder vom System vorgegebene Design vor dem ersten Zeichnen. Schrift und Symbole werden lokal ausgeliefert. Lizenztexte stehen in `public/licenses.txt`.

## GitHub Pages

1. Im GitHub-Repository unter **Settings → Pages → Build and deployment → Source** die Option **GitHub Actions** wählen.
2. Den Branch `main` auf GitHub bereitstellen oder den Workflow **Deploy to GitHub Pages** unter **Actions** manuell starten, sobald er dort vorhanden ist.
3. Der Linux-Workflow in `.github/workflows/deploy.yml` installiert mit `npm ci`, prüft und baut die App und veröffentlicht ausschließlich `dist/`. Die Adresse steht im Deployment des Environments `github-pages`.

Vite verwendet `base: "./"`. Die App benötigt weder Server-Routing noch einen fest eingetragenen Repository-Namen. Sie läuft unter der Domainwurzel und unter einem Projektpfad wie `https://<user>.github.io/<repo>/`.
