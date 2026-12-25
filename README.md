# Lernportal

Lernportal im Browser: Lernzeit erfassen, Aufgaben üben, Fortschritt sehen. Ohne eigenen Server.

Dieses Repository enthält nur das Gerüst. Aufgaben, Lerninhalte und Lernstand liegen im Google Drive des Nutzers, Lernzeiten in seinem Google-Kalender.

- `core/`: Kern, Ansichten, Abgleich zwischen Geräten (`abgleich.js`), Google Drive (`drive.js`), Kalender (`kalender.js`)
- `start.js`: lädt Kern, Inhalte und Ansichten
- `sw.js`: Offline-Betrieb

Die Dateien werden automatisch erzeugt.
