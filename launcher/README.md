# CJLauncher 2

Startbildschirm mit zwei Seiten: vorne Uhr, Wetter, Musik und Schnellauswahl,
dahinter Kalender, To-do, FitAI und Claude. Bauen wie `../android`.

Persönliches (Ort, Gruppen, Claude-Links) liegt nur auf dem Handy, nicht im Code.
Wetter: open-meteo.com, ohne Konto.

Eigene Claude-Einträge vorab: `app/src/main/assets/links.json`, `[{"name":"…","note":"Projekt","url":""}]`.

Zeitlimits: `Limits.java` rechnet, `LockService.java` (Eingabehilfe) misst und sperrt.
Mo bis Fr 7 bis 19 Uhr ist frei, außer an Tagen mit „Urlaub“ im Kalender.

To-dos und Eingabezeile laufen über `/api/launcher` der Web-App; wohin ein Satz
gehört, entscheidet `src/lib/launcher/route.ts`. Termine schreibt der Launcher
selbst in den Kalender auf dem Handy.
