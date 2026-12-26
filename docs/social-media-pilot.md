# WRN-Social-Media-Pilot vom 25. November 2026

## Automatischer Tagesversand

`WRN Daily Social Digest` prüft jede Stunde das aktuelle Sechsstundenfenster in Singapur. Die Fenster beginnen um Mitternacht, 06:00, 12:00 und 18:00 Uhr. Pro Plattform und Fenster versendet der Job höchstens eine Meldung. Die Meldungen stammen aus einer Liste englischsprachiger Quellen, deren Namen und Domains der Workflow abgleicht. Er prüft Sprache und redaktionelle Feed-Hinweise, ruft die Originalseite und die WRN-Startseite ab und bevorzugt die neuesten Meldungen aus den vergangenen 24 Stunden. Bei Bedarf berücksichtigt er Meldungen bis zu 48 Stunden. Der Beitrag enthält die Überschrift, den Namen der Quelle und `https://solinaridao.com/`. Ein manueller Lauf startet standardmäßig in `preview`. Mit `publish` verwendet er das aktuelle reguläre Fenster und dessen Tageslimit.

Für die Aktivierung in GitHub muss `wrn-social-digest` eingerichtet und auf `main` begrenzt sein. Diese Umgebung enthält eigene Secrets `WRN_MASTODON_TOKEN` und `WRN_BLUESKY_APP_PASSWORD`. Für Mastodon gelten dieselben beiden Berechtigungen wie beim manuellen Piloten. Der Bluesky-Zugang erfolgt über ein eigenes widerrufbares App-Passwort ohne Direktnachrichten-Berechtigung. App-Passwörter gewähren breitere Kontorechte als der eng begrenzte Pilot-OAuth-Zugang. Die Automatisierung prüft die fest hinterlegte WRN-DID und den Handle und verwendet den Zugang für Posts. [GitHub-Environments](https://github.com/Blackfront161/Revolution-News-Data/settings/environments) · [Bluesky-API](https://docs.bsky.app/docs/api/com-atproto-server-create-session)

Die Repository-Variable `WRN_SOCIAL_DIGEST_PLATFORMS` akzeptiert `mastodon`, `bluesky` oder `mastodon,bluesky`. Der Versand startet erst mit `WRN_SOCIAL_DIGEST_ENABLED=true`. Fehlt ein Zugang, meldet der Job `waiting for credentials` für diese Plattform und überspringt ihre Zustellung. Der manuelle Pilot behält seine eigene Umgebung, seine Freigabe und seinen OAuth-Zugang. Der bisherige optionale Pilot-Zeitplan setzt aus, während der Tagesversand aktiviert ist.

Der Zustellzweig speichert pro Plattform Zeitfenster, Original-URLs und Überschriften als Prüfsummen. So bleiben auch identische Überschriften mit wechselnder Original-URL gesperrt. Zwischen Zustellversuchen auf derselben Plattform liegen mindestens 90 Minuten. Ein Nachlauf im gleichen Fenster setzt am reservierten Beitrag an. Liegt bereits eine Artikelreservierung vor, überspringt er den Versand. Unklare Zustellungen bleiben gesperrt und erscheinen als Warnung. Bei einem technischen Fehler markiert GitHub den Job als fehlgeschlagen. Wenn geeignete Meldungen fehlen oder um 23 Uhr Singapur-Zeit weniger als drei Zustellungen bestätigt sind, zeigt GitHub eine Warnung. [Zustellzweig](https://github.com/Blackfront161/Revolution-News-Data/tree/wrn-social-delivery)

## Vorschau ausführen

Die Vorschau liegt in einer eigenen E:-Arbeitskopie des öffentlichen Data-Repositories auf Basis von `6532fe1`. `WRN Social Media Preview` läuft zur Prüfung des Social-Media-Änderungsvorschlags und steht nach dessen Übernahme auch manuell zur Verfügung. Der Job Summary zeigt die Entwürfe mit ihren Prüfcodes. Auf einem Standardrunner im öffentlichen Repository benötigt der Job nur `contents: read`. [GitHub Actions](https://github.com/Blackfront161/Revolution-News-Data/actions) · [Manuelle Workflows](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) · [Standardrunner](https://docs.github.com/en/billing/concepts/product-billing/github-actions#included-compute-usage-and-storage)

Mit Node.js 24 aus der Arbeitskopie ausführen.

```powershell
node scripts/social-preview/preview.mjs
node scripts/social-preview/preview.mjs --feed live --check-links
npm ci --ignore-scripts --no-audit --no-fund --prefix scripts/social-preview
node --test 'scripts/social-preview/*.test.mjs'
```

`snapshot` verwendet die drei gespeicherten Metadatensätze aus dem Feed. `live` liest den öffentlichen Feed, kennzeichnet fehlende Meldungen bei gleichbleibender Nummerierung und bricht bei Mehrdeutigkeit ab. `--feed <Datei>` nimmt einen lokalen Feed. Die Redaktion kann mit `--selection <Datei>` eine eigene Auswahl von bis zu drei Original-URLs samt kurzen englischen Texten und optional einer von ihr geprüften Sprachfassung testen. Englische und zusätzliche lokale Fassung stehen im selben Beitrag. Der Feed liefert Quellenname und Datum. Texte und Anhänge der Originale bleiben außerhalb des Posts. [Öffentlicher WRN-Feed](https://blackfront161.github.io/Revolution-News-Data/news-feed.json)

`--check-links` bestätigt die WRN-Domain und den Seiteninhalt per HTTP. Für eine spezifische Artikelseite, einen Kalender- oder Atlas-Eintrag kann die Redaktion `target.url` und einen eindeutigen `target.marker` hinterlegen. Ein Umweg auf eine allgemeine Seite oder eine Antwort ohne den erwarteten Inhalt führt auf die geprüfte Startseite. Ziele, deren relevanter Inhalt erst im Browser rendert, brauchen eine separate redaktionelle Navigationsprüfung. Für die drei ausgewählten Meldungen ließ sich kein direkt öffnender WRN-Artikelleser bestätigen. Deshalb trägt jeder Entwurf den getesteten Startseiten-Link.

## Entwürfe für Mastodon und Bluesky

**Basta** · Mastodon 287/500 · Bluesky 288/300

> Basta maps 25 November demonstrations and events across France against violence targeting women and gender minorities.
>
> Basta recense les mobilisations du 25 novembre en France contre les violences visant les femmes et les minorités de genre.
>
> Source: Basta (FR)
>
> https://solinaridao.com/

[Original von Basta](https://basta.media/25-novembre-carte-des-mobilisations-contre-violences-faites-aux-femmes)

**WoMin** · Mastodon 219/500 · Bluesky 220/300

> In Memirlosho, Kenya, women are pooling savings and organising together to support their households and community. WoMin reports on how their savings groups work.
>
> Source: WoMin African Alliance
>
> https://solinaridao.com/

[Original von WoMin](https://womin.africa/practising-solidarity-economy-womens-collective-action-and-community-finance-in-memirlosho/)

**Freedom News** · Mastodon 198/500 · Bluesky 199/300

> Freedom News reports that a court halted sanctions against Autistici/Inventati, an Italian collective that provides independent digital infrastructure.
>
> Source: Freedom News
>
> https://solinaridao.com/

[Original von Freedom News](https://freedompress.org.uk/2026/11/24/court-halts-sanctions-against-autistici-inventati/)

## Geschützter Versand als manueller Pilot

Der Probelauf überprüft beide offiziellen Schnittstellen mit simulierten Antworten. `WRN Social Media Publish` versendet einen geprüften Entwurf von `main`. Pro Lauf ist eine einzelne Plattform oder `both` möglich.

1. `WRN Social Media Preview` auf `main` mit `feed=live` starten. Einen passenden Entwurf und seinen Prüfcode aus dem Job Summary übernehmen. Sind Einträge aus dem aktuellen Feed gerollt, die Auswahl in `selection.json` redaktionell aktualisieren und neu prüfen.
2. Auf `WRN Social Media Publish` die Plattform oder `both`, die Entwurfsnummer und den Prüfcode wählen. Der erste Job prüft Text, Ziel und Zustellstatus und zeigt die verbleibenden Plattformen im Job Summary. `Blackfront161` gibt diesen Versandjob über **Review deployments** frei. Der Versandjob prüft den Code und Link erneut. Eine Inhalts- oder Linkänderung führt zu einem Abbruch vor dem Senden. Der kombinierte Job sendet nacheinander und meldet Fehler pro Plattform.
3. Nach dem Lauf den Zustellstatus im Job Summary und die Beiträge in den gewählten Profilen prüfen. Ein unklarer Zustellstatus bleibt dauerhaft reserviert. Ein neuer Lauf fordert nur für Plattformen ohne Reservierung eine Freigabe an.

**Zeitgesteuerter Start.** Für einen täglichen automatischen Start um 19:20 Uhr Singapur-Zeit in den Repository-Variablen `WRN_SOCIAL_SCHEDULE_DRAFT`, `WRN_SOCIAL_SCHEDULE_REVIEW_CODE` und `WRN_SOCIAL_SCHEDULE_PLATFORM` setzen, anschließend `WRN_SOCIAL_SCHEDULE_ENABLED` auf `true`. Der Zeitplan ist standardmäßig abgeschaltet. Er verwendet ausschließlich die konfigurierte, geprüfte Meldung, verlangt die redaktionelle Freigabe des Versandjobs und prüft den Feed vor dem Senden. Für Bluesky braucht jeder geplante Pilotlauf eine noch gültige OAuth-Sitzung. [Repository-Variablen](https://github.com/Blackfront161/Revolution-News-Data/settings/variables/actions)

**Geschützte Einstellungen.** `wrn-social-production` ist auf `main` beschränkt und verlangt die Freigabe durch `Blackfront161`. Der automatische Administrator-Bypass ist deaktiviert. Für die Zustellablage auf dem eigenen, gegen Löschen und Force-Push geschützten Zweig `wrn-social-delivery` erhält allein der Versandjob `contents: write` über `GITHUB_TOKEN`. Die Ablage enthält ausschließlich Zustellstatus und öffentliche Beitrags-IDs. [Environment](https://github.com/Blackfront161/Revolution-News-Data/settings/environments) · [Zustellzweig](https://github.com/Blackfront161/Revolution-News-Data/tree/wrn-social-delivery)

- **Mastodon.** Einen eigenen Benutzer-Token mit `write:statuses` und `profile` direkt bei Mastodon erstellen und in `wrn-social-production` als `WRN_MASTODON_TOKEN` eingeben. Der Job prüft Konto-ID `117672173722272702`, Profil `BlackfrontWRN` und das aktuelle Zeichenlimit. [Mastodon-Anwendungen](https://mastodon.social/settings/applications) · [Mastodon-Scopes](https://docs.joinmastodon.org/api/oauth-scopes/)
- **Bluesky.** Kurz vor dem Versand in dieser Arbeitskopie `npm ci --ignore-scripts --no-audit --no-fund --prefix scripts/social-preview` und danach `node scripts/social-preview/authorize-bluesky.mjs` ausführen. Den angezeigten Autorisierungslink im eigenen Browser öffnen und bei Bluesky für `wrnblackfront.bsky.social` die Berechtigung `atproto repo:app.bsky.feed.post?action=create` bestätigen. Das Hilfsskript überträgt die Sitzung direkt in das GitHub-Environment-Secret `WRN_BLUESKY_OAUTH_SESSION`. Sitzungsdaten bleiben im Speicher und im geschützten Secret. Kurzlebige Pilot-Sitzungen bei Ablauf erneut autorisieren. Eine dauerhafte Sitzung mit Speicherung rotierender Tokens ist für einen späteren geplanten Versand separat einzurichten. [Offizielles OAuth-SDK](https://atproto.com/guides/oauth-cli-tutorial) · [Granulare Schreibrechte](https://atproto.com/specs/permission#repo)

Die Zustelllogik reserviert jede kanonische Original-URL je Plattform dauerhaft vor dem Senden. Ein erfolgreicher Versand wird mit der Beitrags-ID bestätigt. Bei unklarem Ergebnis bleibt die Reservierung `pending` auch nach einem Neustart erhalten. Vor jeder manuellen Korrektur das jeweilige öffentliche Konto gegen den freigegebenen Text prüfen. Mastodons Idempotenzschlüssel für die Anfrage gilt laut API nur bis zu einer Stunde. Bluesky erhält einen stabilen AT-Protocol-Record-Key. [Mastodon-Idempotenz](https://docs.joinmastodon.org/methods/statuses/#create) · [AT-Protocol-Record-Keys](https://atproto.com/specs/record-key)

## Reddit-Pilot

**Ziel für einen manuellen Textbeitrag ist r/laborhistory.** Die veröffentlichte Regelübersicht verlangt historische Themen und untersagt nicht genehmigte Eigenwerbung. Der Entwurf enthält die WRN-Zugehörigkeit und verzichtet auf einen Projektlink. r/AskHistory und r/solotravel schließen KI-generierte Beiträge aus, r/travel setzt ein striktes Eigenwerbeverbot durch. Der direkte anonyme Reddit-Abruf lieferte HTTP 403. Für die Prüfung war die öffentlich indexierte Regelfassung von Reddit zugänglich. Die Regeln unmittelbar vor dem manuellen Posten im eigenen Reddit-Konto gegenlesen. [r/laborhistory](https://www.reddit.com/r/laborhistory/) · [r/AskHistory](https://www.reddit.com/r/AskHistory/) · [r/solotravel](https://www.reddit.com/r/solotravel/wiki/completerules/) · [r/travel-Moderatorteam](https://www.reddit.com/r/travel/comments/1w484mz/removed/)

Die Atlas-Reise „Arbeitszeit und politische Gleichberechtigung“ enthält die Stationen Melbourne 1856 und Neuseeland 1893. Der öffentliche Atlas-Datensatz bestätigt beide Stationen. Die historischen Eckdaten stützen das National Museum of Australia und NZ History. [Veröffentlichte Atlas-Reisen](https://solinaridao.com/atlas-edition/web-932-environment-ad596a1c/data/routes.json) · [Achtstundentag in Melbourne](https://www.nma.gov.au/defining-moments/resources/eight-hour-day) · [Wahlrecht in Neuseeland](https://nzhistory.govt.nz/politics/womens-suffrage)

**What gave Melbourne’s eight-hour campaign its leverage in 1856?**

> I’m part of World Revolution News. This question came up while working on a historical atlas route about working time and voting rights.
>
> In 1856, Melbourne stonemasons walked off the job and won an eight-hour day. The route also looks at New Zealand in 1893, where years of petitioning preceded women winning the right to vote in parliamentary elections. I’m curious about the leverage each campaign had. How much did Melbourne’s building boom and the stonemasons’ bargaining position matter, and how quickly did the gains reach workers outside that trade? If you’ve studied either campaign, what source helped you understand who was able to organise and who was left out?
