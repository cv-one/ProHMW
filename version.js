// Single source of truth for the app version and release notes.
// Loaded by index.html (classic script) and by sw.js (importScripts).
// To release: add a new entry at the TOP, then push. Every installed app
// will show an "update available" banner with these notes.
self.HMW_RELEASES = [
  {
    version: '0.9.4',
    date: '2026-12-06',
    en: [
      'Pin documents you need often (floor plan, exposé, contract …) with the pin button: they appear as cards at the top of Documents and on the overview, open with one tap, and can be found with ⌘K. Pins are shared between all devices',
    ],
    de: [
      'Häufig gebrauchte Dokumente (Grundriss, Exposé, Vertrag …) mit dem Pin-Knopf anheften: Sie erscheinen als Karten oben in den Dokumenten und in der Übersicht, öffnen mit einem Tipp und sind über ⌘K zu finden. Angeheftetes gilt auf allen Geräten',
    ],
  },
  {
    version: '0.9.3',
    date: '2026-12-06',
    en: [
      'Close all other tabs with one click: button at the right end of the tab bar (Alt-click closes all of them), also in ⌘K',
      'New app icon in the style of the project illustration: our building with the balconies, the garages and the stairs up to the courtyard, an autumn tree, and the lit window of our flat',
    ],
    de: [
      'Alle anderen Reiter mit einem Klick schließen: Knopf am rechten Ende der Reiterleiste (Alt-Klick schließt alle), auch über ⌘K',
      'Neues App-Symbol im Stil der Projekt-Illustration: unser Haus mit den Balkonen, den Garagen und dem Aufgang zum Innenhof, einem Herbstbaum und dem erleuchteten Fenster unserer Wohnung',
    ],
  },
  {
    version: '0.9.2',
    date: '2026-12-06',
    en: [
      'Photos are kept on the device: after each sync, new photos and previews download in the background, so the viewer opens them straight away in full resolution. Photos deleted elsewhere are removed from the device too',
      'Settings → Photos on this device: keep all photos, download full photos only on Wi-Fi (default), or keep only previews; shows the space used and can fetch missing photos now',
      'Viewer: the next and previous photos are loaded and decoded ahead, and a photo only appears once it is ready (no more blurry first image)',
      'Faster photo grids: the stored previews are read in one go when the app starts, so folders show their photos at once',
      'The app is now called ProHMW (the Google Drive folder keeps its name "Project HMW")',
      'Send photos: select several photos (or use Share in the viewer), they are converted to JPG (3200 or 1600 pixels) and handed to the share menu, e.g. for e-mail or WhatsApp; on desktop browsers without sharing they are downloaded',
    ],
    de: [
      'Fotos werden auf dem Gerät gespeichert: Nach jedem Abgleich werden neue Fotos und Vorschauen im Hintergrund geladen, die Großansicht zeigt sie dann sofort in voller Auflösung. Anderswo gelöschte Fotos werden auch vom Gerät entfernt',
      'Einstellungen → Fotos auf diesem Gerät: alle Fotos behalten, volle Fotos nur im WLAN laden (Standard) oder nur Vorschauen; zeigt den belegten Platz und kann fehlende Fotos sofort laden',
      'Großansicht: Das nächste und vorige Foto werden vorgeladen und aufbereitet, und ein Foto erscheint erst, wenn es fertig ist (kein verschwommenes erstes Bild mehr)',
      'Schnellere Fotoübersichten: Die gespeicherten Vorschauen werden beim Start der App auf einmal gelesen, Ordner zeigen ihre Fotos sofort',
      'Die App heißt jetzt ProHMW (der Ordner im Google Drive behält seinen Namen „Project HMW“)',
      'Fotos verschicken: mehrere Fotos auswählen (oder „Teilen“ in der Großansicht), sie werden in JPG umgewandelt (3200 oder 1600 Pixel) und ans Teilen-Menü übergeben, z. B. für Mail oder WhatsApp; im Desktop-Browser ohne Teilen werden sie heruntergeladen',
    ],
  },
  {
    version: '0.9.1',
    date: '2026-12-06',
    en: [
      'Fix: a device that was updated after a photo folder was created elsewhere now fetches it (and anything else an older version skipped) once',
      'Photo viewer: portrait photos fit the window completely; two-finger scrolling moves a zoomed photo, pinch or ⌘ + scroll zooms, a sideways swipe goes to the next photo',
      'Tags on single photos (e.g. Bathroom, Floor): in the viewer, or for several selected photos at once; filter by them in a folder',
      'Photos: new view "All photos" across all folders, filtered by photo tag, trade or search',
    ],
    de: [
      'Behoben: Ein Gerät, das erst nach dem Anlegen eines Fotoordners auf einem anderen Gerät aktualisiert wurde, holt ihn jetzt einmalig ab (und alles andere, was eine ältere Version übersprungen hat)',
      'Großansicht: Hochformatfotos passen ganz ins Fenster; mit zwei Fingern scrollen verschiebt ein gezoomtes Foto, zwei Finger auseinander oder ⌘ + Scrollen zoomt, seitlich wischen geht zum nächsten Foto',
      'Tags für einzelne Fotos (z. B. Bad, Boden): in der Großansicht oder für mehrere ausgewählte Fotos auf einmal; im Ordner danach filtern',
      'Fotos: neue Ansicht „Alle Fotos“ über alle Ordner, nach Foto-Tag, Gewerk oder Suche gefiltert',
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-06',
    en: [
      'New: Photos. Create photo folders per room or construction phase (title, date, description, tags, trades, companies) and add photos from the gallery or by drag and drop',
      'Photos are shrunk to 3200 pixels (enough to zoom into details, about 0.5–1 MB each); location data is removed',
      'Viewer: swipe or arrow keys, zoom with double-click/-tap, two fingers or scrolling, captions, cover photo, download',
      'Trades and companies show their photo folders, e.g. to document a company\'s progress',
      'Sharing needs the sync script version 4 (Settings shows the steps): each folder then appears in Google Drive under Project HMW / Photos',
    ],
    de: [
      'Neu: Fotos. Fotoordner pro Raum oder Bauphase anlegen (Titel, Datum, Beschreibung, Tags, Gewerke, Firmen) und Fotos aus der Galerie oder per Drag & Drop hinzufügen',
      'Fotos werden auf 3200 Pixel verkleinert (genug zum Hineinzoomen, ca. 0,5–1 MB pro Foto); Standortdaten werden entfernt',
      'Großansicht: wischen oder Pfeiltasten, zoomen per Doppelklick/-tipp, zwei Fingern oder Scrollen, Beschreibung, Titelbild, Herunterladen',
      'Gewerke und Firmen zeigen ihre Fotoordner, z. B. um den Fortschritt einer Firma zu dokumentieren',
      'Zum Teilen braucht es Version 4 des Sync-Skripts (die Einstellungen zeigen die Schritte): jeder Ordner erscheint dann im Google Drive unter Project HMW / Photos',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-06',
    en: [
      'Calmer light theme: warm whites from our room colour concept instead of bright white, softer lines',
      'New highlight colour bronze; Settings → Appearance lets each device pick bronze, sage, blue-grey or old rose',
    ],
    de: [
      'Ruhigeres helles Design: warme Weißtöne aus unserem Farbkonzept statt grellem Weiß, weichere Linien',
      'Neue Akzentfarbe Bronze; unter Einstellungen → Darstellung kann jedes Gerät Bronze, Salbei, Blaugrau oder Altrosa wählen',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-06',
    en: [
      'New trade "Planning & advice" (e.g. pollutant surveys, architects, consultants); added once to existing projects',
      'Clicking next to a window, Escape or ✕ no longer loses what you typed: the app asks whether to discard it',
      'New highlight colour: moss green instead of blue',
      'Settings → About: choose when to look for updates (automatically or only on start) and "Check for updates" (also in ⌘K)',
      'Automatic mode also checks when you switch back to the app window (Mac), and syncs then if the last sync is 15+ minutes old',
    ],
    de: [
      'Neues Gewerk „Planung & Beratung“ (z. B. Schadstoff-/Asbestanalyse, Architekt:innen, Beratung); wird bestehenden Projekten einmal hinzugefügt',
      'Klick neben ein Fenster, Esc oder ✕ verwirft Eingaben nicht mehr ungefragt: die App fragt zuerst nach',
      'Neue Akzentfarbe: Moosgrün statt Blau',
      'Einstellungen → Über: wann nach Updates gesucht wird (automatisch oder nur beim Start) und „Nach Updates suchen“ (auch über ⌘K)',
      'Automatisch prüft auch beim Zurückwechseln ins App-Fenster (Mac) und synchronisiert dann, wenn der letzte Sync 15+ Minuten her ist',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-05',
    en: [
      'New calendar page: all todos, appointments, deadlines and (optionally) the activity log in a month view or as a list',
      'Optional shared Google Calendar: ticked todos and appointments are put in it and kept up to date; its other events show in the app',
      'Calendar filters: only in the app, app + calendar, other calendar events; plus by kind',
      'Needs the sync script version 3 for the Google Calendar (Settings shows the steps)',
    ],
    de: [
      'Neue Seite „Kalender“: alle Aufgaben, Termine, Fristen und auf Wunsch der Verlauf als Monat oder Liste',
      'Optional gemeinsamer Google Kalender: angehakte Aufgaben und Termine werden eingetragen und aktuell gehalten; seine anderen Termine erscheinen in der App',
      'Kalenderfilter: nur in der App, App + Kalender, andere Kalendertermine; dazu nach Art',
      'Für den Google Kalender braucht es das Sync-Script Version 3 (die Einstellungen zeigen die Schritte)',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-05',
    en: [
      'Companies: "Todo" button on the company page for follow-ups like "call again on day X"',
      'Todos: optional time, quick dates (tomorrow, in 3 days, 1 week, 2 weeks) and the contact person to call',
      'Todos: "Add to Google Calendar" so your phone reminds you',
    ],
    de: [
      'Firmen: Knopf „Aufgabe“ auf der Firmenseite, z. B. „am Tag X nochmal anrufen“',
      'Aufgaben: optionale Uhrzeit, Schnellwahl fürs Datum (morgen, in 3 Tagen, 1 Woche, 2 Wochen) und die Ansprechperson',
      'Aufgaben: „In Google Kalender eintragen“, damit das Handy erinnert',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-05',
    en: [
      'Companies: several contact people, each with role, phone and e-mail',
      'Log entries: note who you spoke with; new entries suggest the person from the last contact',
      'Documents get a date: the day you add them, changeable to the date in the document ("From file" reads PDF/photo metadata if you like)',
      'Documents: filter by period and by "belongs to" (companies, General, internal), sort by date or name, group by month',
    ],
    de: [
      'Firmen: mehrere Ansprechpersonen, jeweils mit Funktion, Telefon und E-Mail',
      'Verlauf: festhalten, mit wem gesprochen wurde; neue Einträge schlagen die Person vom letzten Kontakt vor',
      'Dokumente haben ein Datum: anfangs der Tag des Hochladens, änderbar auf das Datum im Dokument („Aus Datei“ liest bei Bedarf PDF- bzw. Foto-Metadaten)',
      'Dokumente: nach Zeitraum und Zuordnung (Firmen, Allgemein, intern) filtern, nach Datum oder Name sortieren, nach Monat gruppieren',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-05',
    en: [
      'New "General" page: property management, insurance, energy & internet, authorities, bank … with contract numbers and their documents',
      'New "Links" page: collect useful websites with tags, filter, sorting and grouping',
      'Documents: tags with suggestions, filter by tag, group by trade, tag or file type',
      'Tag several documents or links at once; rename or delete a tag everywhere',
    ],
    de: [
      'Neue Seite „Allgemein“: Hausverwaltung, Versicherungen, Energie & Internet, Behörden, Bank … mit Vertragsnummern und zugehörigen Dokumenten',
      'Neue Seite „Links“: nützliche Webseiten sammeln, mit Tags, Filter, Sortierung und Gruppierung',
      'Dokumente: Tags mit Vorschlägen, Filter nach Tag, Gruppierung nach Gewerk, Tag oder Dateityp',
      'Mehrere Dokumente oder Links auf einmal taggen; Tags überall umbenennen oder löschen',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-05',
    en: [
      'Google Drive sync: all data and documents in a "Project HMW" folder in your Drive, shared between all devices',
      'Connect your partner\'s phone with a link sent by e-mail',
      'Status bar shows the sync state; daily backups in the Drive folder',
    ],
    de: [
      'Google-Drive-Sync: alle Daten und Dokumente in einem Ordner „Project HMW“ in deinem Drive, auf allen Geräten gleich',
      'Handy der Partnerin per Link (E-Mail) verbinden',
      'Statusleiste zeigt den Sync-Zustand; tägliche Sicherungen im Drive-Ordner',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-05',
    en: [
      'First version: trades, companies, activity log, waiting list, todos, contacts, documents and notes',
      'English / German, dark / light theme, works offline, installable on Mac and Android',
    ],
    de: [
      'Erste Version: Gewerke, Firmen, Verlauf, Warteliste, Aufgaben, Kontakte, Dokumente und Notizen',
      'Englisch / Deutsch, dunkles / helles Design, offline nutzbar, installierbar auf Mac und Android',
    ],
  },
];
self.HMW_VERSION = self.HMW_RELEASES[0].version;
