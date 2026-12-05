// Single source of truth for the app version and release notes.
// Loaded by index.html (classic script) and by sw.js (importScripts).
// To release: add a new entry at the TOP, then push. Every installed app
// will show an "update available" banner with these notes.
self.HMW_RELEASES = [
  {
    version: '0.3.0',
    date: '2026-12-05',
    en: [
      'Documents: tags (e.g. Offer, Invoice, Floor plan) with suggestions',
      'Filter documents by tag and group them by trade, tag or file type',
    ],
    de: [
      'Dokumente: Tags (z. B. Angebot, Rechnung, Grundriss) mit Vorschlägen',
      'Dokumente nach Tag filtern und nach Gewerk, Tag oder Dateityp gruppieren',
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
