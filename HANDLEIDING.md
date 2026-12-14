# Handleiding: de HuisHouding in ChatGPT of Claude

Met deze koppeling kan uw assistent meekijken in het eigenarenportaal van uw VvE
(dehuishouding.twinq.nl). U stelt een vraag in gewone taal en Claude zoekt het antwoord
op in het portaal: uw saldo, vergaderstukken, documenten, mededelingen en de financiële
overzichten.

De hulpmiddelen zijn bedoeld om gegevens te lezen en documenten te downloaden. Er zijn
geen aparte hulpmiddelen voor betalingen, stemmen of reparatiemeldingen. Inloggen en
filters wijzigen kunnen wel formulieren op het portaal versturen.

## Installeren in ChatGPT desktop

1. Installeer Node.js 24 LTS en Google Chrome of Microsoft Edge. Gebruik op Windows
   Windows 11. Deze koppeling gebruikt een lokaal gesprek in de desktopapp.
2. Download `de-huishouding.zip` uit de artifacts van een geslaagde **Test and package**
   run op GitHub (of uit een release zodra die beschikbaar is). Pak de ZIP uit in een
   vaste map. De server en zijn afhankelijkheden zijn al gebouwd.
3. Kopieer `.env.example` naar `.env` en vul uw portaalgegevens in. In PowerShell kan dat
   met `Copy-Item .env.example .env`, gevolgd door `notepad .env`. Zet het wachtwoord
   tussen aanhalingstekens om spaties en `#` te behouden. Houd dit bestand privé; plak
   uw wachtwoord niet in een gesprek.
4. Open in ChatGPT **Settings > MCP servers > Add server**. Kies **STDIO**, geef de
   naam `de-huishouding` op, gebruik `node` als opdracht en voeg het volledige pad naar
   `dist/index.js` als één argument toe. Bijvoorbeeld op Windows:
   `C:\Users\Alice\Apps\de-huishouding\dist\index.js`.
   Als `node` niet gevonden wordt, gebruik dan `C:\Program Files\nodejs\node.exe`.
5. Sla op en kies **Restart**. Controleer met `/mcp` of de verbinding werkt.

Na wijzigingen in `.env` moet u de MCP-server opnieuw starten. Bewaar uw `.env` bij
een update. De uitgebreide instructies staan in [README.md](README.md#install-in-chatgpt-desktop).
Het bestand `.mcpb` hieronder is bedoeld voor Claude Desktop.

## Wat u nodig heeft voor Claude Desktop

- De app **Claude Desktop** (Mac of Windows), te downloaden op https://claude.ai/download
- Uw gebruikersnaam en wachtwoord van het portaal
- Google Chrome of Microsoft Edge op de computer (meestal al aanwezig)

## Installeren in Claude Desktop

1. Download het bestand `de-huishouding.mcpb`.
2. Open Claude Desktop en dubbelklik daarna op het gedownloade bestand. Gebeurt er niets?
   Ga dan in Claude Desktop naar **Settings > Extensions** en sleep het bestand in dat
   venster.
3. Klik op **Install**.
4. Vul uw **gebruikersnaam** en **wachtwoord** van het portaal in. Let op hoofdletters.
   De overige velden kunt u laten staan.
5. Klik op **Save** en zet de extensie aan.

## Gebruiken

Begin een nieuw gesprek in Claude en stel uw vraag, bijvoorbeeld:

- "Wat is mijn huidige saldo bij de VvE?"
- "Vat de notulen van de laatste ledenvergadering samen."
- "Hoe verhouden de uitgaven van dit jaar zich tot de begroting?"
- "Welke reparatieverzoeken staan er nog open?"
- "Sla het meerjarenonderhoudsplan op in mijn Downloads."

De eerste keer vraagt Claude om toestemming om de extensie te gebruiken. Het eerste
antwoord duurt iets langer, omdat er eerst wordt ingelogd.

## Als het niet werkt

| Melding | Wat u kunt doen |
| --- | --- |
| Gebruikersnaam of wachtwoord niet ingevuld of niet geaccepteerd | Controleer of u op de website zelf kunt inloggen. Wijzig voor ChatGPT uw `.env` en herstart de MCP-server. Gebruik in Claude **Settings > Extensions > de HuisHouding > Configure**. Na een afgewezen login worden geen nieuwe pogingen gedaan totdat de server herstart. |
| Portaal niet bereikbaar of reageert niet | Controleer uw internetverbinding en probeer het over een paar minuten opnieuw. |
| Geen Chrome of Edge gevonden | Er wordt eenmalig een browser gedownload (ongeveer 150 MB). Probeer het na een paar minuten opnieuw, of installeer Google Chrome. |
| Het portaal ziet er anders uit dan verwacht | Het portaal is waarschijnlijk vernieuwd. Vraag naar een nieuwere versie van de extensie. |

## Privacy

De server draait op uw eigen computer. Bij de handmatige ChatGPT-installatie staat uw
wachtwoord als leesbare tekst in `.env`; bewaar dit bestand privé. De Claude-extensie
gebruikt de wachtwoordopslag van Claude Desktop. Wat de assistent in het portaal leest,
wordt onderdeel van uw gesprek. Het eigenarenregister bevat gegevens van uw
buren; ga daar zorgvuldig mee om. Zie [PRIVACY.md](PRIVACY.md) voor de details.

Deze extensie is een onafhankelijk project en is niet verbonden aan de HuisHouding of
Twinq.
