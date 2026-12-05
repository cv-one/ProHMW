// Translations + date/money formatting.
// Every key maps to [English, German]. Use {name} for placeholders and
// "one|many" for plurals (picked by the {n} value).
import { getPrefs, setPrefs } from './prefs.js';
import { parseDate, daysFromToday } from './utils.js';
import * as store from './store.js';

const D = {
  // navigation
  'nav.home': ['Overview', 'Übersicht'],
  'nav.explorer': ['Explorer', 'Explorer'],
  'nav.trades': ['Trades', 'Gewerke'],
  'nav.waiting': ['Waiting', 'Ausstehend'],
  'nav.todos': ['Todos', 'Aufgaben'],
  'nav.contacts': ['Contacts', 'Kontakte'],
  'nav.docs': ['Documents', 'Dokumente'],
  'nav.notes': ['Notes', 'Notizen'],
  'nav.settings': ['Settings', 'Einstellungen'],
  'nav.general': ['General', 'Allgemein'],
  'nav.links': ['Links', 'Links'],
  'nav.more': ['More', 'Mehr'],

  // common
  'common.back': ['Back', 'Zurück'],
  'common.close': ['Close', 'Schließen'],
  'common.confirm': ['Are you sure?', 'Bist du sicher?'],
  'common.cancel': ['Cancel', 'Abbrechen'],
  'common.delete': ['Delete', 'Löschen'],
  'common.save': ['Save', 'Speichern'],
  'common.edit': ['Edit', 'Bearbeiten'],
  'common.add': ['Add', 'Hinzufügen'],
  'common.none': ['— none —', '— keine —'],
  'common.all': ['All', 'Alle'],
  'common.search': ['Search…', 'Suchen…'],
  'common.notes': ['Notes', 'Notizen'],
  'common.date': ['Date', 'Datum'],
  'common.time': ['Time', 'Uhrzeit'],
  'common.trade': ['Trade', 'Gewerk'],
  'common.company': ['Company', 'Firma'],
  'common.contact': ['Contact', 'Kontakt'],
  'common.note': ['Note', 'Notiz'],
  'common.todo': ['Todo', 'Aufgabe'],
  'common.link': ['Link', 'Link'],
  'common.status': ['Status', 'Status'],
  'common.call': ['Call', 'Anrufen'],
  'common.error': ['Something went wrong', 'Etwas ist schiefgelaufen'],
  'common.deleted': ['Deleted', 'Gelöscht'],
  'common.notFound': ['This item no longer exists.', 'Dieser Eintrag existiert nicht mehr.'],
  'common.onePerLine': ['One per line', 'Eine pro Zeile'],
  'common.showAll': ['Show all', 'Alle anzeigen'],
  'rel.today': ['today', 'heute'],

  // people
  'people.me': ['Me', 'Ich'],
  'people.partner': ['Partner', 'Partnerin'],
  'people.both': ['Both', 'Beide'],

  // company status pipeline
  'cstatus.new': ['New', 'Neu'],
  'cstatus.contacted': ['Contacted', 'Angefragt'],
  'cstatus.visit': ['Site visit', 'Besichtigung'],
  'cstatus.offer': ['Offer received', 'Angebot erhalten'],
  'cstatus.hired': ['Hired', 'Beauftragt'],
  'cstatus.declined': ['Declined', 'Abgesagt'],

  // trade status
  'tstatus.planning': ['Planning', 'Planung'],
  'tstatus.quotes': ['Collecting offers', 'Angebote einholen'],
  'tstatus.hired': ['Hired', 'Vergeben'],
  'tstatus.progress': ['In progress', 'In Arbeit'],
  'tstatus.done': ['Done', 'Erledigt'],

  // default trades (names are editable afterwards)
  'trade.d.bathroom': ['Bathroom / WC', 'Bad / WC'],
  'trade.d.kitchen': ['Kitchen', 'Küche'],
  'trade.d.walls': ['Walls & paint', 'Wände & Malerei'],
  'trade.d.electrical': ['Electrical', 'Elektro'],
  'trade.d.floors': ['Floors', 'Böden'],

  // trade
  'trade.new': ['New trade', 'Neues Gewerk'],
  'trade.edit': ['Edit trade', 'Gewerk bearbeiten'],
  'trade.name': ['Name', 'Name'],
  'trade.icon': ['Icon', 'Symbol'],
  'trade.color': ['Colour', 'Farbe'],
  'trade.status': ['Status', 'Status'],
  'trade.budget': ['Budget', 'Budget'],
  'trade.committed': ['Committed', 'Beauftragt'],
  'trade.companies': ['Companies', 'Firmen'],
  'trade.offers': ['Offer comparison', 'Angebotsvergleich'],
  'trade.noOffers': ['No offers yet. Log an offer on a company to compare it here.', 'Noch keine Angebote. Erfasse ein Angebot bei einer Firma, um es hier zu vergleichen.'],
  'trade.noCompanies': ['No companies yet for this trade.', 'Noch keine Firmen für dieses Gewerk.'],
  'trade.lowest': ['lowest', 'günstigstes'],
  'trade.confirmDelete': ['Delete the trade "{name}"? Companies stay in your list.', 'Gewerk „{name}“ löschen? Die Firmen bleiben erhalten.'],

  // company
  'company.new': ['New company', 'Neue Firma'],
  'company.add': ['Add company', 'Firma hinzufügen'],
  'company.edit': ['Edit company', 'Firma bearbeiten'],
  'company.name': ['Company name', 'Firmenname'],
  'company.trades': ['Trades', 'Gewerke'],
  'company.people': ['Contact people', 'Ansprechpersonen'],
  'company.addPerson': ['Add contact person', 'Ansprechperson hinzufügen'],
  'person.name': ['Name', 'Name'],
  'person.role': ['Role', 'Funktion'],
  'person.rolePh': ['e.g. project manager, sales', 'z. B. Projektleitung, Verkauf'],
  'person.edit': ['Edit contact person', 'Ansprechperson bearbeiten'],
  'person.remove': ['Remove', 'Entfernen'],
  'person.confirmDelete': ['Remove {name} as a contact person? Log entries keep their text.', '{name} als Ansprechperson entfernen? Verlaufseinträge bleiben erhalten.'],
  'entry.person': ['With whom', 'Mit wem'],
  'company.website': ['Website', 'Website'],
  'company.openWebsite': ['Open website', 'Website öffnen'],
  'company.status': ['Status', 'Status'],
  'company.phones': ['Phone numbers', 'Telefonnummern'],
  'company.emails': ['E-mail addresses', 'E-Mail-Adressen'],
  'company.address': ['Address', 'Adresse'],
  'company.noActivity': ['No activity yet', 'Noch keine Aktivität'],
  'company.timeline': ['Activity', 'Verlauf'],
  'company.emptyTimeline': ['Nothing logged yet. Start with the inquiry you sent.', 'Noch nichts erfasst. Beginne mit deiner Anfrage.'],
  'company.addContact': ['Add phone, e-mail or website', 'Telefon, E-Mail oder Website ergänzen'],
  'company.confirmDelete': ['Delete "{name}" and its whole activity log?', '„{name}“ samt Verlauf löschen?'],

  // contact extraction
  'extract.toggle': ['Find phone numbers & e-mails in text', 'Telefonnummern & E-Mails aus Text übernehmen'],
  'extract.help': ['Open the company\'s contact or imprint page, select all (⌘A / Ctrl+A), copy and paste it here.', 'Kontakt- oder Impressumsseite der Firma öffnen, alles markieren (⌘A / Strg+A), kopieren und hier einfügen.'],
  'extract.placeholder': ['Paste text from the website…', 'Text von der Website einfügen…'],
  'extract.run': ['Find', 'Suchen'],
  'extract.addAll': ['Add all', 'Alle übernehmen'],
  'extract.none': ['Nothing found.', 'Nichts gefunden.'],

  // log entries
  'entry.inquiry': ['Inquiry sent', 'Anfrage gesendet'],
  'entry.call': ['Phone call', 'Telefonat'],
  'entry.email': ['E-mail', 'E-Mail'],
  'entry.appointment': ['Appointment', 'Termin'],
  'entry.offer': ['Offer received', 'Angebot erhalten'],
  'entry.followup': ['Follow-up', 'Nachgefragt'],
  'entry.order': ['Order placed', 'Beauftragt'],
  'entry.rejection': ['Declined', 'Absage'],
  'entry.note': ['Note', 'Notiz'],
  'entry.new': ['New entry', 'Neuer Eintrag'],
  'entry.edit': ['Edit entry', 'Eintrag bearbeiten'],
  'entry.more': ['More', 'Mehr'],
  'entry.title': ['Summary', 'Kurzbeschreibung'],
  'entry.titlePh.inquiry': ['e.g. Asked for an offer for the bathroom', 'z. B. Angebot fürs Bad angefragt'],
  'entry.titlePh.call': ['e.g. Will send dates for a site visit', 'z. B. Schickt Termine für Besichtigung'],
  'entry.titlePh.email': ['e.g. Sent floor plan', 'z. B. Grundriss geschickt'],
  'entry.titlePh.appointment': ['e.g. Site visit for measurements', 'z. B. Besichtigung zum Ausmessen'],
  'entry.titlePh.offer': ['e.g. Offer no. 2024-118', 'z. B. Angebot Nr. 2024-118'],
  'entry.titlePh.followup': ['e.g. Asked about the offer', 'z. B. Wegen Angebot nachgefragt'],
  'entry.titlePh.order': ['e.g. Signed order', 'z. B. Auftrag unterschrieben'],
  'entry.titlePh.rejection': ['e.g. No capacity until summer', 'z. B. Keine Kapazität bis Sommer'],
  'entry.titlePh.note': ['Short note', 'Kurze Notiz'],
  'entry.amount': ['Amount', 'Betrag'],
  'entry.validUntil': ['Valid until', 'Gültig bis'],
  'entry.waiting': ['Waiting for a reply', 'Warte auf Antwort'],
  'entry.expectedBy': ['expected by', 'erwartet bis'],
  'entry.closesOpen': ['This answers {n} open request(s) – close them', 'Beantwortet {n} offene Anfrage(n) – abschließen'],
  'entry.attach': ['Attach files', 'Dateien anhängen'],
  'entry.addToCalendar': ['Add to Google Calendar', 'In Google Kalender eintragen'],
  'entry.downloadIcs': ['Download calendar file (.ics)', 'Kalenderdatei laden (.ics)'],
  'entry.waitingSince': ['Open · logged {d}', 'Offen · erfasst {d}'],
  'entry.noTimeHint': ['Tip: add a time to put it in your calendar.', 'Tipp: Uhrzeit ergänzen, um den Termin in den Kalender zu übernehmen.'],
  'entry.confirmDelete': ['Delete this entry?', 'Diesen Eintrag löschen?'],

  // waiting
  'waiting.subtitle': ['{n} open · {o} overdue', '{n} offen · {o} überfällig'],
  'waiting.overdue': ['Overdue', 'Überfällig'],
  'waiting.overdueShort': ['overdue', 'überfällig'],
  'waiting.since': ['sent {d}', 'gesendet {d}'],
  'waiting.expected': ['expected {d}', 'erwartet {d}'],
  'waiting.followUp': ['Follow up', 'Nachfassen'],
  'waiting.followedUp': ['Follow-up logged – waiting again', 'Nachfassen erfasst – wartet erneut'],
  'waiting.logReply': ['Log the reply', 'Antwort erfassen'],
  'waiting.close': ['Done', 'Erledigt'],
  'waiting.closed': ['Closed', 'Abgeschlossen'],
  'waiting.closedOn': ['Closed on {d}', 'Abgeschlossen am {d}'],
  'waiting.reopen': ['Reopen', 'Wieder öffnen'],
  'waiting.none': ['Nothing open – you are not waiting for anyone.', 'Nichts offen – du wartest auf niemanden.'],
  'waiting.noneFilter': ['Nothing open for this filter.', 'Nichts offen für diesen Filter.'],
  'waiting.recentlyClosed': ['Recently closed', 'Zuletzt abgeschlossen'],

  // todos
  'todo.new': ['New todo', 'Neue Aufgabe'],
  'todo.edit': ['Edit todo', 'Aufgabe bearbeiten'],
  'todo.title': ['What needs to be done?', 'Was ist zu tun?'],
  'todo.assignee': ['Who', 'Wer'],
  'todo.due': ['Due', 'Fällig'],
  'todo.done': ['Done', 'Erledigt'],
  'todo.toggle': ['Mark as done', 'Als erledigt markieren'],
  'todo.quickPh': ['Add a todo…', 'Aufgabe hinzufügen…'],
  'todo.task': ['Todo', 'Aufgabe'],
  'todo.addForCompany': ['Add todo (e.g. call back)', 'Aufgabe anlegen (z. B. zurückrufen)'],
  'todo.titlePhCompany': ['e.g. Call again about the offer', 'z. B. Nochmal anrufen wegen Angebot'],
  'todo.time': ['Time (optional)', 'Uhrzeit (optional)'],
  'todo.person': ['Contact person', 'Ansprechperson'],
  'todo.dueIn.tomorrow': ['Tomorrow', 'Morgen'],
  'todo.dueIn.in3': ['In 3 days', 'In 3 Tagen'],
  'todo.dueIn.week': ['In 1 week', 'In 1 Woche'],
  'todo.dueIn.twoWeeks': ['In 2 weeks', 'In 2 Wochen'],
  'todo.noDue': ['No date', 'Kein Datum'],
  'todo.addToCalendar': ['Add to Google Calendar', 'In Google Kalender eintragen'],
  'todo.calendarHint': ['The calendar reminds you on your phone; the app itself sends no notifications.', 'Der Kalender erinnert dich am Handy; die App selbst schickt keine Benachrichtigungen.'],
  'todo.subtitle': ['{n} open', '{n} offen'],
  'todo.fOpen': ['Open', 'Offen'],
  'todo.fDone': ['Done', 'Erledigt'],
  'todo.none': ['No open todos.', 'Keine offenen Aufgaben.'],
  'todo.g.overdue': ['Overdue', 'Überfällig'],
  'todo.g.today': ['Today', 'Heute'],
  'todo.g.week': ['Next 7 days', 'Nächste 7 Tage'],
  'todo.g.later': ['Later', 'Später'],
  'todo.g.someday': ['No date', 'Ohne Datum'],
  'todo.g.done': ['Done', 'Erledigt'],
  'todo.confirmDelete': ['Delete this todo?', 'Diese Aufgabe löschen?'],

  // contacts
  'contact.new': ['New contact', 'Neuer Kontakt'],
  'contact.edit': ['Edit contact', 'Kontakt bearbeiten'],
  'contact.name': ['Name', 'Name'],
  'contact.role': ['Role', 'Rolle'],
  'contact.rolePh': ['e.g. Property management', 'z. B. Hausverwaltung'],
  'contact.org': ['Organisation', 'Organisation'],
  'contact.phone': ['Phone', 'Telefon'],
  'contact.email': ['E-mail', 'E-Mail'],
  'contact.subtitle': ['{p} people · {c} companies', '{p} Personen · {c} Firmen'],
  'contact.people': ['People', 'Personen'],
  'contact.companies': ['Companies', 'Firmen'],
  'contact.empty': ['No contacts yet.', 'Noch keine Kontakte.'],
  'contact.confirmDelete': ['Delete the contact "{name}"?', 'Kontakt „{name}“ löschen?'],

  // documents
  'docs.upload': ['Upload', 'Hochladen'],
  'docs.uploaded': ['1 file added|{n} files added', '1 Datei hinzugefügt|{n} Dateien hinzugefügt'],
  'docs.none': ['No documents.', 'Keine Dokumente.'],
  'docs.empty': ['Upload documents you need regularly: floor plan, contract, offers, measurements…', 'Lade Dokumente hoch, die du regelmäßig brauchst: Grundriss, Kaufvertrag, Angebote, Maße…'],
  'docs.open': ['Open', 'Öffnen'],
  'docs.download': ['Download', 'Herunterladen'],
  'docs.edit': ['Edit document', 'Dokument bearbeiten'],
  'docs.name': ['File name', 'Dateiname'],
  'docs.missing': ['The file is not available yet (it is uploaded by the device that added it).', 'Die Datei ist noch nicht verfügbar (sie wird vom Gerät hochgeladen, auf dem sie hinzugefügt wurde).'],
  'docs.subtitle': ['1 document|{n} documents', '1 Dokument|{n} Dokumente'],
  'docs.general': ['General', 'Allgemein'],
  'docs.localHint': ['Files are stored on this device only. Set up Google Drive sync in Settings to have them everywhere.', 'Dateien liegen nur auf diesem Gerät. Mit dem Google-Drive-Sync (Einstellungen) sind sie überall verfügbar.'],
  'docs.syncHint': ['Files are stored in the "Project HMW / Documents" folder in Google Drive and downloaded when you open them.', 'Dateien liegen im Ordner „Project HMW / Documents“ in Google Drive und werden beim Öffnen geladen.'],
  'docs.drop': ['Drop files to upload', 'Dateien zum Hochladen ablegen'],
  'docs.tagSuggestions': ['Offer,Invoice,Contract,Floor plan,Photo,Measurements,Warranty,Manual', 'Angebot,Rechnung,Vertrag,Grundriss,Foto,Maße,Garantie,Anleitung'],
  'docs.groupBy': ['Group by', 'Gruppieren'],
  'docs.group.none': ['None', 'Keine'],
  'docs.group.trade': ['Trade', 'Gewerk'],
  'docs.group.tag': ['Tag', 'Tag'],
  'docs.group.type': ['Type', 'Typ'],
  'docs.type.pdf': ['PDF', 'PDF'],
  'docs.type.image': ['Images', 'Bilder'],
  'docs.type.office': ['Office documents', 'Office-Dokumente'],
  'docs.type.other': ['Other files', 'Sonstige Dateien'],
  'docs.generalHint': ['Link it to an entry of the General page (e.g. the insurance policy).', 'Mit einem Eintrag der Seite „Allgemein“ verknüpfen (z. B. die Versicherungspolizze).'],

  'tags.label': ['Tags', 'Tags'],
  'tags.ph': ['Add a tag …', 'Tag hinzufügen …'],
  'tags.hint': ['Enter or comma adds a tag. Tap a suggestion to add it.', 'Mit Enter oder Komma hinzufügen, oder einen Vorschlag antippen.'],
  'tags.remove': ['Remove tag {tag}', 'Tag {tag} entfernen'],
  'tags.none': ['No tag', 'Ohne Tag'],
  'tags.filter': ['Filter by tag', 'Nach Tag filtern'],
  'tags.clear': ['Clear filter', 'Filter aufheben'],
  'tags.manage': ['Rename or delete tags', 'Tags umbenennen oder löschen'],
  'tags.manageHint': ['Changes apply to every item with that tag. Renaming to an existing tag merges both.', 'Änderungen gelten für alle Einträge mit diesem Tag. Umbenennen in einen vorhandenen Tag führt beide zusammen.'],
  'tags.noneYet': ['No tags yet.', 'Noch keine Tags.'],
  'tags.rename': ['Rename', 'Umbenennen'],
  'tags.renamed': ['Tag renamed', 'Tag umbenannt'],
  'tags.usedBy': ['used once|used {n} times', '1× verwendet|{n}× verwendet'],
  'tags.confirmDelete': ['Remove the tag "{tag}" from 1 item? The item itself stays.|Remove the tag "{tag}" from {n} items? The items themselves stay.', 'Tag „{tag}“ von 1 Eintrag entfernen? Der Eintrag selbst bleibt.|Tag „{tag}“ von {n} Einträgen entfernen? Die Einträge selbst bleiben.'],
  'tags.select': ['Select', 'Auswählen'],
  'tags.selectHint': ['Select several items to tag them at once', 'Mehrere auswählen, um sie gemeinsam zu taggen'],
  'tags.selected': ['1 selected|{n} selected', '1 ausgewählt|{n} ausgewählt'],
  'tags.selectAll': ['Select all', 'Alle auswählen'],
  'tags.selectNone': ['Select none', 'Auswahl aufheben'],
  'tags.editSelected': ['Edit tags', 'Tags bearbeiten'],
  'tags.done': ['Done', 'Fertig'],
  'tags.bulkTitle': ['Tags of 1 item|Tags of {n} items', 'Tags für 1 Eintrag|Tags für {n} Einträge'],
  'tags.addTo': ['Add tags', 'Tags hinzufügen'],
  'tags.removeFrom': ['Remove tags', 'Tags entfernen'],
  'tags.removeHint': ['Tap a tag to remove it from the selection (number = how many have it).', 'Tag antippen, um ihn bei der Auswahl zu entfernen (Zahl = wie viele ihn haben).'],
  'tags.updated': ['1 item updated|{n} items updated', '1 Eintrag geändert|{n} Einträge geändert'],

  'links.subtitle': ['1 link|{n} links', '1 Link|{n} Links'],
  'links.new': ['New link', 'Neuer Link'],
  'links.edit': ['Edit link', 'Link bearbeiten'],
  'links.url': ['Web address', 'Webadresse'],
  'links.title': ['Title', 'Titel'],
  'links.titlePh': ['Short name, e.g. Tile shop', 'Kurzer Name, z. B. Fliesenhändler'],
  'links.empty': ['Collect useful websites here: shops, inspiration, subsidies, manuals … Give them tags to find them again.', 'Sammle hier nützliche Webseiten: Shops, Inspiration, Förderungen, Anleitungen … Mit Tags findest du sie schnell wieder.'],
  'links.tagSuggestions': ['Shop,Inspiration,Manual,Subsidy,Authority,Price comparison,Video', 'Shop,Inspiration,Anleitung,Förderung,Behörde,Preisvergleich,Video'],
  'links.copy': ['Copy link', 'Link kopieren'],
  'links.copied': ['Link copied', 'Link kopiert'],
  'links.confirmDelete': ['Delete the link "{name}"?', 'Link „{name}“ löschen?'],
  'links.sortBy': ['Sort', 'Sortieren'],
  'links.sort.name': ['A–Z', 'A–Z'],
  'links.sort.new': ['Newest', 'Neueste'],
  'links.sort.site': ['Website', 'Website'],

  'general.subtitle': ['Property management, insurance, utilities … everything about the flat', 'Hausverwaltung, Versicherungen, Versorger … alles rund um die Wohnung'],
  'general.new': ['New entry', 'Neuer Eintrag'],
  'general.empty': ['Keep everything about the flat that isn\'t the renovation here: property management, insurance, electricity and internet, authorities, bank … Start with a category:', 'Hier kommt alles rund um die Wohnung hin, was nicht die Renovierung ist: Hausverwaltung, Versicherungen, Strom und Internet, Behörden, Bank … Beginne mit einer Kategorie:'],
  'general.hint': ['Entries also appear under Contacts. Documents like policies or contracts can be attached to each entry.', 'Einträge erscheinen auch unter Kontakte. Dokumente wie Polizzen oder Verträge lassen sich jedem Eintrag zuordnen.'],
  'general.name': ['Name / company', 'Name / Firma'],
  'general.namePh': ['e.g. Wiener Städtische – home insurance', 'z. B. Wiener Städtische – Haushaltsversicherung'],
  'general.category': ['Category (General page)', 'Kategorie (Seite „Allgemein“)'],
  'general.categoryHint': ['With a category the entry appears on the General page.', 'Mit Kategorie erscheint der Eintrag auf der Seite „Allgemein“.'],
  'general.noCategory': ['— none (contact only) —', '— keine (nur Kontakt) —'],
  'general.number': ['Customer / contract / policy no.', 'Kunden- / Vertrags- / Polizzennr.'],
  'general.numberShort': ['No.', 'Nr.'],
  'general.numberPh': ['e.g. policy number', 'z. B. Polizzennummer'],
  'general.person': ['Contact person', 'Ansprechperson'],
  'general.copyNumber': ['Copy number', 'Nummer kopieren'],
  'general.numberCopied': ['Number copied', 'Nummer kopiert'],
  'gcat.management': ['Property management', 'Hausverwaltung'],
  'gcat.insurance': ['Insurance', 'Versicherungen'],
  'gcat.utilities': ['Energy & internet', 'Energie & Internet'],
  'gcat.authority': ['Authorities', 'Behörden & Ämter'],
  'gcat.finance': ['Bank & finance', 'Bank & Finanzierung'],
  'gcat.services': ['Services', 'Dienstleister'],
  'gcat.neighbours': ['Neighbours', 'Nachbarn'],
  'gcat.other': ['Other', 'Sonstiges'],
  'docs.date': ['Document date', 'Dokumentdatum'],
  'docs.dateHint': ['Starts as the day you added it. Change it to the date written in the document.', 'Anfangs der Tag des Hochladens. Ändere es auf das Datum, das im Dokument steht.'],
  'docs.uploadedOn': ['Uploaded {d}', 'Hochgeladen am {d}'],
  'docs.readDate': ['Read the date from the file (PDF metadata, photo date)', 'Datum aus der Datei lesen (PDF-Metadaten, Aufnahmedatum)'],
  'docs.readDateShort': ['From file', 'Aus Datei'],
  'docs.dateFound': ['Date taken from the file: {d}', 'Datum aus der Datei übernommen: {d}'],
  'docs.dateModified': ['No date inside the file – using its last-modified date: {d}', 'Kein Datum in der Datei – Änderungsdatum übernommen: {d}'],
  'docs.noDate': ['No date found in the file', 'Kein Datum in der Datei gefunden'],
  'docs.internalHint': ['Without a company or General entry, the document counts as internal.', 'Ohne Firma und ohne Allgemein-Eintrag gilt das Dokument als intern.'],
  'docs.origin': ['Belongs to', 'Zuordnung'],
  'docs.origin.all': ['All', 'Alle'],
  'docs.origin.company': ['Companies', 'Firmen'],
  'docs.origin.general': ['General', 'Allgemein'],
  'docs.origin.internal': ['Internal', 'Intern'],
  'docs.period': ['Period', 'Zeitraum'],
  'docs.period.all': ['Any time', 'Alle'],
  'docs.period.30d': ['Last 30 days', 'Letzte 30 Tage'],
  'docs.period.12m': ['Last 12 months', 'Letzte 12 Monate'],
  'docs.period.year': ['This year', 'Dieses Jahr'],
  'docs.period.lastYear': ['Last year', 'Letztes Jahr'],
  'docs.period.custom': ['From – to …', 'Von – bis …'],
  'docs.from': ['From', 'Von'],
  'docs.to': ['To', 'Bis'],
  'docs.sort.new': ['Newest first', 'Neueste zuerst'],
  'docs.sort.old': ['Oldest first', 'Älteste zuerst'],
  'docs.sort.name': ['Name A–Z', 'Name A–Z'],
  'docs.group.month': ['Month', 'Monat'],
  'docs.resetFilters': ['Reset', 'Zurücksetzen'],
  'docs.shown': ['{n} of {total}', '{n} von {total}'],
  'docs.confirmDelete': ['Delete "{name}"?', '„{name}“ löschen?'],

  // notes
  'notes.new': ['New note', 'Neue Notiz'],
  'notes.untitled': ['Untitled note', 'Notiz ohne Titel'],
  'notes.empty': ['No notes yet', 'Noch keine Notizen'],
  'notes.none': ['No notes yet.', 'Noch keine Notizen.'],
  'notes.saved': ['Saved {d}', 'Gespeichert {d}'],
  'notes.pin': ['Pin', 'Anheften'],
  'notes.titlePh': ['Title', 'Titel'],
  'notes.bodyPh': ['Write something…', 'Schreib etwas…'],
  'notes.noTrade': ['No trade', 'Kein Gewerk'],
  'notes.confirmDelete': ['Delete this note?', 'Diese Notiz löschen?'],

  // share
  'share.title': ['Share', 'Teilen'],
  'share.toPartner': ['E-mail to {name}', 'Per E-Mail an {name}'],
  'share.system': ['Share via…', 'Teilen über…'],
  'share.email': ['Write an e-mail…', 'E-Mail schreiben…'],
  'share.copy': ['Copy text', 'Text kopieren'],
  'share.copied': ['Copied', 'Kopiert'],
  'share.setPartner': ['Tip: add your partner\'s e-mail address to send with one tap:', 'Tipp: E-Mail-Adresse der Partnerin hinterlegen, um mit einem Tipp zu senden:'],

  // explorer & status bar
  'explorer.collapse': ['Collapse all', 'Alle einklappen'],
  'explorer.unassigned': ['Without trade', 'Ohne Gewerk'],
  'explorer.hide': ['Hide side bar', 'Seitenleiste ausblenden'],
  'status.local': ['This device', 'Dieses Gerät'],
  'status.saved': ['Saved', 'Gespeichert'],
  'status.saving': ['Saving…', 'Speichert…'],
  'status.error': ['Not saved!', 'Nicht gespeichert!'],

  // updates
  'update.short': ['Update available', 'Update verfügbar'],
  'update.title': ['New version {v} available', 'Neue Version {v} verfügbar'],
  'update.later': ['Later', 'Später'],
  'update.reload': ['Update now', 'Jetzt aktualisieren'],

  // command palette
  'palette.title': ['Search & commands', 'Suche & Befehle'],
  'palette.placeholder': ['Search companies, contacts, notes… or type a command', 'Firmen, Kontakte, Notizen suchen… oder Befehl eingeben'],
  'palette.command': ['Command', 'Befehl'],
  'palette.view': ['View', 'Ansicht'],
  'palette.toggleTheme': ['Toggle dark / light', 'Dunkel / hell umschalten'],
  'palette.switchLang': ['Deutsch / English', 'English / Deutsch'],
  'palette.noResults': ['No results', 'Keine Treffer'],

  // overview
  'home.trades': ['Trades', 'Gewerke'],
  'home.statWaiting': ['Waiting for reply', 'Warte auf Antwort'],
  'home.statTodos': ['Open todos', 'Offene Aufgaben'],
  'home.statOffers': ['Offers received', 'Angebote erhalten'],
  'home.statHired': ['Trades awarded', 'Gewerke vergeben'],
  'home.statBudget': ['Committed', 'Beauftragt'],
  'home.ofBudget': ['of {b} budget', 'von {b} Budget'],
  'home.budgetUsed': ['{p} % of budget committed', '{p} % des Budgets beauftragt'],
  'home.overdueN': ['{n} overdue', '{n} überfällig'],
  'home.noneOverdue': ['none overdue', 'nichts überfällig'],
  'home.dueN': ['{n} due', '{n} fällig'],
  'home.nCompanies': ['1 company|{n} companies', '1 Firma|{n} Firmen'],
  'home.nOffers': ['1 offer|{n} offers', '1 Angebot|{n} Angebote'],
  'home.nWaiting': ['{n} open', '{n} offen'],
  'home.lowest': ['Lowest offer', 'Günstigstes Angebot'],
  'home.appointments': ['Upcoming appointments', 'Nächste Termine'],
  'home.noAppointments': ['No appointments planned.', 'Keine Termine geplant.'],

  // settings
  'settings.appearance': ['Appearance', 'Darstellung'],
  'settings.language': ['Language', 'Sprache'],
  'settings.theme': ['Theme', 'Design'],
  'settings.themeSystem': ['System', 'System'],
  'settings.themeDark': ['Dark', 'Dunkel'],
  'settings.themeLight': ['Light', 'Hell'],
  'settings.deviceHint': ['Language and theme are saved per device.', 'Sprache und Design werden pro Gerät gespeichert.'],
  'settings.people': ['People', 'Personen'],
  'settings.myName': ['My name', 'Mein Name'],
  'settings.myEmail': ['My e-mail', 'Meine E-Mail'],
  'settings.partnerName': ['Partner\'s name', 'Name Partnerin'],
  'settings.partnerEmail': ['Partner\'s e-mail', 'E-Mail Partnerin'],
  'settings.peopleHint': ['Used to assign todos and to share things by e-mail.', 'Wird für Aufgaben-Zuweisung und zum Teilen per E-Mail verwendet.'],
  'settings.project': ['Project', 'Projekt'],
  'settings.projectName': ['Project name', 'Projektname'],
  'settings.address': ['Address of the apartment', 'Adresse der Wohnung'],
  'settings.currency': ['Currency', 'Währung'],
  'settings.sync': ['Google Drive sync', 'Google-Drive-Sync'],

  // sync
  'sync.introTitle': ['Share everything between Mac, phone and your partner', 'Alles teilen zwischen Mac, Handy und Partnerin'],
  'sync.intro': ['A small script in your Google account stores all data and documents in a "Project HMW" folder in your Google Drive. Set it up once (about 5 minutes):', 'Ein kleines Skript in deinem Google-Konto speichert alle Daten und Dokumente in einem Ordner „Project HMW“ in deinem Google Drive. Einmalig einrichten (ca. 5 Minuten):'],
  'sync.step1': ['Open script.google.com → "New project" and replace the code with the sync script:', 'script.google.com öffnen → „Neues Projekt“ und den Code durch das Sync-Skript ersetzen:'],
  'sync.copyScript': ['Copy script', 'Skript kopieren'],
  'sync.scriptCopied': ['Script copied – paste it in the editor', 'Skript kopiert – im Editor einfügen'],
  'sync.step2': ['Save, choose the function "setup" at the top and click ▶ Run. Allow access (Advanced → Go to project). The log shows your sync key.', 'Speichern, oben die Funktion „setup“ wählen und ▶ Ausführen. Zugriff erlauben (Erweitert → Zu Projekt wechseln). Im Protokoll steht dein Sync-Schlüssel.'],
  'sync.step3': ['Deploy → New deployment → type "Web app" → Execute as: Me · Who has access: Anyone → Deploy. Copy the web app URL.', 'Bereitstellen → Neue Bereitstellung → Typ „Web-App“ → Ausführen als: Ich · Zugriff: Jeder → Bereitstellen. Web-App-URL kopieren.'],
  'sync.step4': ['Paste URL and key here and connect.', 'URL und Schlüssel hier einfügen und verbinden.'],
  'sync.url': ['Web app URL', 'Web-App-URL'],
  'sync.key': ['Sync key', 'Sync-Schlüssel'],
  'sync.connect': ['Connect', 'Verbinden'],
  'sync.connecting': ['Connecting…', 'Verbinde…'],
  'sync.connected': ['Connected – data is synced', 'Verbunden – Daten werden synchronisiert'],
  'sync.connectedTitle': ['Connected to Google Drive', 'Mit Google Drive verbunden'],
  'sync.alreadyConnected': ['This device is already connected.', 'Dieses Gerät ist bereits verbunden.'],
  'sync.notConnected': ['Not synced – set up Google Drive sync', 'Nicht synchronisiert – Google-Drive-Sync einrichten'],
  'sync.notConnectedHint': ['Data is only on this device. Click to set up Google Drive sync.', 'Daten liegen nur auf diesem Gerät. Klicken, um Google-Drive-Sync einzurichten.'],
  'sync.clickToSync': ['Click to sync now', 'Klicken, um jetzt zu synchronisieren'],
  'sync.syncing': ['Syncing…', 'Synchronisiere…'],
  'sync.syncedAt': ['Synced {t}', 'Synchronisiert {t}'],
  'sync.offline': ['Offline – will sync later', 'Offline – synchronisiert später'],
  'sync.error': ['Sync error', 'Sync-Fehler'],
  'sync.lastSync': ['Last sync: {d}, {t}', 'Letzte Synchronisation: {d}, {t}'],
  'sync.syncNow': ['Sync now', 'Jetzt synchronisieren'],
  'sync.openFolder': ['Open Drive folder', 'Drive-Ordner öffnen'],
  'sync.inviteTitle': ['Connect {name}\'s phone', 'Handy von {name} verbinden'],
  'sync.inviteText': ['Send the connect link. On the phone: open it in Chrome, confirm "Connect", then ⋮ → "Add to home screen" → Install. Use the same link for your own phone.', 'Verbindungslink schicken. Am Handy: in Chrome öffnen, „Verbinden“ bestätigen, dann ⋮ → „Zum Startbildschirm hinzufügen“ → Installieren. Derselbe Link funktioniert auch für dein eigenes Handy.'],
  'sync.inviteMail': ['Send link by e-mail', 'Link per E-Mail senden'],
  'sync.copyLink': ['Copy link', 'Link kopieren'],
  'sync.inviteSubject': ['Project HMW – our renovation app', 'Project HMW – unsere Renovierungs-App'],
  'sync.inviteBody': ['Hi {name},\n\nthis link connects the Project HMW app to our shared data:\n\n{link}\n\n1. Open the link on your phone in Chrome.\n2. Confirm "Connect".\n3. Chrome menu ⋮ → "Add to home screen" → Install.\n\nPlease don\'t forward this link – it works like a password.', 'Hallo {name},\n\ndieser Link verbindet die App Project HMW mit unseren gemeinsamen Daten:\n\n{link}\n\n1. Link am Handy in Chrome öffnen.\n2. „Verbinden“ bestätigen.\n3. Chrome-Menü ⋮ → „Zum Startbildschirm hinzufügen“ → Installieren.\n\nBitte nicht weiterleiten – der Link funktioniert wie ein Passwort.'],
  'sync.inviteConfirm': ['Connect this device to the shared Project HMW data in Google Drive?', 'Dieses Gerät mit den gemeinsamen Project-HMW-Daten in Google Drive verbinden?'],
  'sync.keyHint': ['The sync key and the connect link work like a password – only share them with your partner. If one ever leaks: run "resetKey" in the script and reconnect the devices.', 'Sync-Schlüssel und Verbindungslink wirken wie ein Passwort – nur mit der Partnerin teilen. Falls einer je in falsche Hände gerät: im Skript „resetKey“ ausführen und die Geräte neu verbinden.'],
  'sync.disconnect': ['Disconnect this device', 'Dieses Gerät trennen'],
  'sync.disconnectConfirm': ['Stop syncing on this device? The data on this device stays.', 'Synchronisation auf diesem Gerät beenden? Die Daten auf dem Gerät bleiben erhalten.'],
  'sync.outdatedShort': ['Links don\'t sync yet: the sync script in Google needs an update.', 'Links werden noch nicht synchronisiert: Das Sync-Skript bei Google braucht ein Update.'],
  'sync.outdatedTitle': ['Please update the sync script', 'Bitte das Sync-Skript aktualisieren'],
  'sync.outdatedText': ['This version of the app has new kinds of data (links) that the script in your Google account doesn\'t know yet. Everything else keeps syncing; links follow automatically after the update.', 'Diese App-Version hat neue Daten (Links), die das Skript in deinem Google-Konto noch nicht kennt. Alles andere wird weiter synchronisiert; die Links folgen nach dem Update automatisch.'],
  'sync.outdatedStep1': ['Copy the new script, open script.google.com → Project HMW Sync, replace all code and save.', 'Neues Skript kopieren, script.google.com → Project HMW Sync öffnen, den ganzen Code ersetzen und speichern.'],
  'sync.outdatedStep2': ['Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy.', 'Bereitstellen → Bereitstellungen verwalten → ✏️ Bearbeiten → Version: Neue Version → Bereitstellen.'],
  'sync.outdatedStep3': ['Back here: Sync now. The URL and key stay the same.', 'Zurück hier: Jetzt synchronisieren. URL und Schlüssel bleiben gleich.'],
  'sync.errUrl': ['That doesn\'t look like a web app URL (https://script.google.com/macros/s/…/exec).', 'Das ist keine Web-App-URL (https://script.google.com/macros/s/…/exec).'],
  'sync.errKey': ['The sync key is wrong.', 'Der Sync-Schlüssel ist falsch.'],
  'sync.errDeploy': ['The script did not answer correctly. Check the deployment: Execute as "Me", access "Anyone".', 'Das Skript antwortet nicht richtig. Bereitstellung prüfen: Ausführen als „Ich“, Zugriff „Jeder“.'],
  'sync.errNetwork': ['No connection to Google. Are you online?', 'Keine Verbindung zu Google. Bist du online?'],
  'sync.errOther': ['Sync failed: {m}', 'Synchronisation fehlgeschlagen: {m}'],
  'settings.data': ['Data & backup', 'Daten & Sicherung'],
  'settings.export': ['Export backup', 'Sicherung exportieren'],
  'settings.exported': ['Backup downloaded', 'Sicherung heruntergeladen'],
  'settings.import': ['Import / merge', 'Importieren / zusammenführen'],
  'settings.imported': ['Imported – 1 new item|Imported – {n} new items', 'Importiert – 1 neuer Eintrag|Importiert – {n} neue Einträge'],
  'settings.importError': ['This is not a Project HMW backup file.', 'Das ist keine Project-HMW-Sicherung.'],
  'settings.reset': ['Delete all data', 'Alle Daten löschen'],
  'settings.resetConfirm': ['Delete ALL data on this device? Export a backup first!', 'ALLE Daten auf diesem Gerät löschen? Vorher eine Sicherung exportieren!'],
  'settings.dataHint': ['Import merges a backup with the data here (newer changes win), so you can move data between devices.', 'Import führt eine Sicherung mit den Daten hier zusammen (neuere Änderungen gewinnen) – so lassen sich Daten zwischen Geräten übertragen.'],
  'settings.storage': ['Storage used on this device: {used} of {quota}', 'Speicher auf diesem Gerät: {used} von {quota}'],
  'settings.about': ['About', 'Über'],
  'settings.shortcuts': ['Shortcuts: ⌘K / Ctrl+K search & commands · ⌘B / Ctrl+B side bar · Esc close', 'Tastenkürzel: ⌘K / Strg+K Suche & Befehle · ⌘B / Strg+B Seitenleiste · Esc schließen'],

  // errors
  'error.title': ['This view crashed.', 'Diese Ansicht ist abgestürzt.'],
  'error.home': ['Back to overview', 'Zur Übersicht'],
};

export const lang = () => (getPrefs().lang === 'de' ? 'de' : 'en');
/** Switch language. Default trades that still carry their default name are renamed too. */
export function setLang(l) {
  const from = lang();
  if (l === from) return;
  const fi = from === 'de' ? 1 : 0, ti = l === 'de' ? 1 : 0;
  for (const tr of store.list('trades')) {
    const e = tr.key && D['trade.d.' + tr.key];
    if (e && tr.name === e[fi]) store.update('trades', tr.id, { name: e[ti] });
  }
  setPrefs({ lang: l });
}
export const hasKey = (key) => key in D;
export const allKeys = () => Object.keys(D);
const locale = () => (lang() === 'de' ? 'de-AT' : 'en-GB');

export function t(key, vars) {
  const e = D[key];
  let s = e ? e[lang() === 'de' ? 1 : 0] : key;
  if (s.includes('|') && vars && vars.n != null) s = s.split('|')[Number(vars.n) === 1 ? 0 : 1];
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}

export function fmtDate(s, opts) {
  const d = parseDate(s);
  if (!d) return '';
  return new Intl.DateTimeFormat(locale(), opts || { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

/** 'YYYY-MM' → "March 2026" / "März 2026". */
export function fmtMonth(ym) {
  const d = parseDate(ym + '-01');
  return d ? new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' }).format(d) : ym;
}

/** Clock time of an ISO timestamp, e.g. "14:05". */
export function fmtClock(iso) {
  const d = parseDate(iso);
  return d ? new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(d) : '';
}

export const fmtTime = (hhmm) => (hhmm ? hhmm + (lang() === 'de' ? ' Uhr' : '') : '');

/** "today", "tomorrow", "in 3 days", "5 days ago"; plain date beyond a month. */
export function relDays(s) {
  const n = daysFromToday(s);
  if (n == null) return '';
  if (Math.abs(n) > 30) return fmtDate(s);
  return new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' }).format(n, 'day');
}

export function fmtMoney(n, compact = false) {
  if (n == null || n === '') return '';
  const currency = store.getState().settings.currency || 'EUR';
  const opts = { style: 'currency', currency, maximumFractionDigits: Number(n) % 1 ? 2 : 0 };
  if (compact && Math.abs(n) >= 100000) Object.assign(opts, { notation: 'compact', maximumFractionDigits: 1 });
  return new Intl.NumberFormat(locale(), opts).format(n);
}

export function personName(who) {
  const s = store.getState().settings;
  if (who === 'partner') return s.partnerName || t('people.partner');
  if (who === 'both') return t('people.both');
  return s.myName || t('people.me');
}
