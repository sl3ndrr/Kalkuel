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
| `npm run smoke` | Nach dem Build die Seite unter `/Kalkuel/` mit Reduced Motion, Kerninteraktionen und Theme testen. Unter Windows läuft Edge, unter Linux Chrome. Mit `CHROME_PATH` lässt sich ein anderer Chromium-Browser wählen. |

## Bedienung

- Enter fügt unter der aktiven Zeile eine Zeile ein. ↑ und ↓ wechseln die Zeile oder innerhalb eines Bruchs zwischen Zähler und Nenner. Strg+Enter dupliziert die Zeile, Strg+Entf entfernt sie. Strg+Z und Strg+Y navigieren durch maximal 100 Änderungen.
- Komma und Punkt gelten als Dezimalzeichen. Vollständige Tausendergruppen wie in `1.234,56` und `1 234,56` sind ebenfalls zulässig. Ganzzahlige Stellen werden in Formeln und Ergebnissen in Dreiergruppen angezeigt. Die Einstellungen bieten schmale Leerzeichen (Standard) oder Punkte als Tausendertrennzeichen. Semikolon trennt Argumente, etwa `mean(1,5;2;3)`, `root(3;8)` und `log(8;2)`.
- `a=5` definiert eine Variable für Folgezeilen. `ans` verwendet das letzte gültige Ergebnis und überspringt Leerzeilen, Syntaxfehler und undefinierte Rechnungen. `#2` verknüpft Zeile 2. Tippen auf ein früheres Ergebnis fügt die Referenz ein. Einfügen und Löschen nummeriert Referenzen neu. Ein gelöschtes Ziel erscheint als ungültiges `#0`.
- Standard ist GRAD. RAD verwendet Bogenmaß. Im komplexen Modus gilt RAD und die Prozenttaste wird zu `i`. Der Modus lässt sich in den Einstellungen wieder ausschalten.
- Mit `/` oder der Bruchtaste wird der Ausdruck links vom Cursor zum Zähler. Der Cursor springt in den Nenner. Probiere `2+3`, dann `/`, dann `4+1`. Das ergibt `(2+3)/(4+1) = 1`. Am Ende des Nenners setzt → den Cursor hinter den Bruch. Jetzt ergibt `+2` insgesamt `3`. Mit `(` direkt vor einem Bruch klammerst du ihn als Ganzes ein.
- Zähler und Nenner lassen sich direkt in der Formel bearbeiten. F2 oder ein Doppelklick öffnet die Textbearbeitung. Escape kehrt zur Formel zurück. Die lineare Anzeige für Braille bleibt dauerhaft beim Text. Sie übersetzt ihn nicht in Brailleschrift.
- Mit Strg+V lässt sich auch LaTeX einfügen, etwa `\frac{2}{3}\cdot7+\frac{1}{3}\cdot4.5`. Der Import unterstützt unter anderem Brüche, Wurzeln, Potenzen, π und die Rechnerfunktionen. Unbekannte Befehle bleiben als Text erhalten.
- Rechtsklick oder Umschalt+F10 öffnet das Zeilenmenü. Dort kannst du die Formel als LaTeX oder als Rechnertext wie `2/3*7+1/3*4.5` kopieren, das Ergebnis kopieren, einfügen und Zeilen duplizieren oder löschen. Für „Einfügen“ kann der Browser nach Zugriff auf die Zwischenablage fragen. In den Einstellungen lässt sich das Zeilenmenü abschalten.
- Der Doppelpfeil in der Kopfleiste wechselt zwischen kompakter und fensterfüllender Ansicht. Ziehe dort die Leiste über der Tastatur nach oben oder unten, um die Tasten zu vergrößern oder zu verkleinern. Mit Tab erreichst du die Leiste auch per Tastatur. ↑ und ↓ ändern die Höhe, Pos1 und Ende wählen die kleinste und größte Einstellung. Kalkül speichert die gewählte Aufteilung lokal.
- Die Einstellungen bieten fünf Farbschemata für den hellen und dunklen Modus. Auf Smartphones werden passende Rechner-Apps empfohlen. Über „Kalkül im Browser öffnen“ gelangst du zum Rechner.

## Rechenregeln

- Potenzen werden von rechts ausgewertet. `2^3^2` entspricht `2^(3^2)` und ergibt `512`. Potenzen haben Vorrang vor dem Vorzeichen, daher ergibt `-2^2` den Wert `−4` und `(-2)^2` den Wert `4`. Kalkül setzt `0^0` auf `1`.
- Bei genau halbem Abstand rundet `round` zur größeren Zahl. Daher gilt `round(-1.5) = −1` und `round(1.5) = 2`.
- Im reellen Modus lässt Kalkül bei negativer Basis nur ganzzahlige Exponenten zu. `(-8)^(1/3)` ergibt daher „undefiniert“. Für die reelle dritte Wurzel nutze `root(3;-8)`. Sie ergibt `−2`.

## Prozentrechnung

| Eingabe | Rechnung | Ergebnis |
| --- | --- | --- |
| `10%` | 10 / 100 | 0,1 |
| `200+10%` | 200 + 200 × 10 / 100 | 220 |
| `200-10%` | 200 − 200 × 10 / 100 | 180 |
| `200*10%` | 200 × 10 / 100 | 20 |
| `200/10%` | 200 / (10 / 100) | 2000 |
| `200+10%+5%` | 220 + 220 × 5 / 100 | 231 |
| `100+10%+10%` | 110 + 110 × 10 / 100 | 121 |
| `50%+50%` | 0,5 + 0,5 × 50 / 100 | 0,75 |

Bei Addition und Subtraktion bezieht sich eine Prozentangabe unmittelbar rechts vom Operator auf dessen linken Wert. Klammern um die Prozentangabe und ein Vorzeichen ändern diese Regel nicht. Innerhalb anderer Ausdrücke gilt die Prozentangabe als Bruchteil, etwa in `200+10%*2` mit Ergebnis `200,2`. Formeldarstellung, Rechnertext und LaTeX behalten die Prozentnotation bei. Beim Import in Kalkül gilt die beschriebene Rechnersemantik.

## Genauigkeit der Engine

- Ganze Zahlen, Dezimalzahlen und Brüche werden als gekürzte rationale Zahlen mit BigInt-Zähler und positivem BigInt-Nenner gespeichert. Die vier Grundrechenarten, ganzzahlige Potenzen, Prozentrechnung, Mittelwerte und berechenbare exakte Wurzeln bleiben exakt.
- Irrationale Ergebnisse, etwa π, e, allgemeine trigonometrische Funktionen, Logarithmen und nicht als Bruch darstellbare Wurzeln oder Potenzen, werden mit decimal.js und 64 signifikanten Dezimalstellen berechnet. Bekannte exakte Werte wie `log(8;2)=3`, `sqrt(1/9)=1/3` und `sin(30)=1/2` in GRAD bleiben rationale Zahlen.
- Komplexe Zahlen verwenden dieselben Zahlentypen für Real- und Imaginärteil. Nicht ganzzahlige komplexe Potenzen liefern den Hauptwert.
- Ganze Zahlen erscheinen vollständig. Endliche exakte Dezimalbrüche behalten alle Stellen. Sehr kleine Werte erscheinen ggf. in Exponentialschreibweise. Periodische Brüche und angenäherte Ergebnisse werden für die Anzeige auf bis zu zehn Nachkommastellen bzw. in Exponentialschreibweise gerundet. Der Bruchschalter zeigt den echten gekürzten Bruch bei rationalen Ergebnissen. Variablen, `ans` und Zeilenverweise behalten den internen Wert.
- Zähler und Nenner sind auf je 4096 Dezimalziffern begrenzt. Daher berechnet Kalkül Fakultäten von `0!` bis `1494!` exakt. Ab `1495!` meldet Kalkül, dass die Fakultät den Rechenbereich überschreitet. Negative und nicht ganzzahlige Argumente ergeben „undefiniert“.
- Ganzzahlige Potenzen sind in der Regel auf Exponenten von −32768 bis 32768 begrenzt. Angenäherte Dezimalwerte liegen im Exponentenbereich von −4096 bis 4096. Für sehr große trigonometrische Argumente im Bogenmaß gilt eine zusätzliche Grenze. Division durch null, mathematisch nicht definierte Ergebnisse und andere Überschreitungen der Rechengrenzen erscheinen als „undefiniert“. Bei angenäherten Werten kann z. B. starke Auslöschung die Genauigkeit reduzieren.

## Aufbau und Gestaltung

`src/parser.ts` erzeugt einen Syntaxbaum ohne dynamische Codeausführung. `engine.ts` wertet das Blatt von oben nach unten aus. `real.ts` enthält die rationalen und hochpräzisen Dezimaloperationen. `numeric.ts` implementiert komplexe Zahlen und Funktionen. `sheet.ts` verwaltet stabile Zeilen-IDs und den Änderungsverlauf. `main.ts`, `keypad.ts`, `style.css` und `motion.ts` verbinden Bedienung, Darstellung und Animation.

Die Web-Adaption von Android 17 orientiert sich an [Material 3 Expressive](https://developer.android.com/design/ui/wear/guides/get-started/levels-expression). CSS-Variablen definieren Farben und Oberflächen. CSS und Web Animations API übernehmen Formwechsel, Berührungswellen und gedämpfte Federbewegungen. `prefers-reduced-motion` schaltet die Animationen ab. Ein Skript im Dokumentkopf setzt das gespeicherte oder vom System vorgegebene Design vor dem ersten Zeichnen. Schrift und Symbole werden lokal ausgeliefert. Lizenztexte stehen in `public/licenses.txt`.

## GitHub Pages

1. Im GitHub-Repository unter **Settings → Pages → Build and deployment → Source** die Option **GitHub Actions** wählen.
2. Der Workflow **CI and GitHub Pages** stellt den PR-Check `verify` für `main` bereit. PRs mit ausschließlich `README.md`- und `docs/**`-Änderungen prüfen nur den Diff.
3. Ein Push auf `main` oder ein manueller Start auf `main` führt stets `npm ci`, `npm run check`, `npm run build` und `npm run smoke` mit npm-Cache aus. Nur wenn der geprüfte Commit noch die Spitze von `main` ist, veröffentlicht der Deploy-Job das erzeugte `dist/`. Die Adresse steht im Deployment des Environments `github-pages`.

Vite verwendet `base: "./"`. Die App benötigt weder Server-Routing noch einen fest eingetragenen Repository-Namen. Sie läuft unter der Domainwurzel und unter einem Projektpfad wie `https://<user>.github.io/<repo>/`.
