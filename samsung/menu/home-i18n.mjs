// Text for the home menu and the phone customisation page.
export const LANGUAGES = { it: 'Italiano', en: 'English' };
const TEXT = {
  it: {
    hello: 'Ciao', locale: 'it-IT', inputs: 'Ingressi', customize: 'Personalizza', settings: 'Impostazioni', samsung: 'Samsung',
    tv: 'TV in diretta', games: 'Giochi', gallery: 'Galleria', background: 'Sfondo', language: 'Lingua', order: 'Ordine delle app',
    byUse: 'Più usate prima', manual: 'Ordine mio', scan: 'Inquadra il codice con il telefono per aggiungere foto, nome e città, e per sistemare le app.',
    connecting: 'Connessione…', ready: 'Pronto', phoneConnected: 'Telefono connesso', cantOpen: 'Impossibile aprire questa app', cantInput: 'Impossibile aprire questo ingresso',
    photoFirst: 'Prima aggiungi una foto dal telefono', tomorrow: 'Domani', rain: 'Pioggia', highLow: 'Max / min °C',
    glow: 'Bagliore', night: 'Notte', aurora: 'Aurora', sunset: 'Tramonto', photo: 'La mia foto',
    clear: 'Sereno', partly: 'Poco nuvoloso', overcast: 'Coperto', fog: 'Nebbia', snow: 'Neve', storm: 'Temporale', drizzle: 'Pioggerella', rainy: 'Pioggia',
    title: 'Personalizza la mia TV', choosePhoto: 'Scegli una foto', name: 'Il tuo nome', save: 'Salva', city: 'Città per il meteo', find: 'Cerca',
    apps: 'App: sposta, nascondi o usa una tua immagine', hide: 'Nascondi', show: 'Mostra', photoBtn: 'Foto', reset: 'Ripristina', up: 'Sposta prima', down: 'Sposta dopo',
    connected: 'Connesso alla TV', lost: 'Non connesso. Tieni aperto Personalizza sulla TV. Nuovo tentativo…', openTv: 'Apri Personalizza sulla TV e inquadra il codice QR.',
    sending: 'Invio della foto…', badPhoto: 'Impossibile leggere questa foto', noCity: 'Città non trovata', cityError: 'Ricerca della città non riuscita',
    moveHint: 'Se sposti un’app, l’ordine passa a “Ordine mio”.'
  },
  en: {
    hello: 'Hey', locale: 'en-GB', inputs: 'Inputs', customize: 'Customize', settings: 'Settings', samsung: 'Samsung',
    tv: 'Live TV', games: 'Games', gallery: 'Gallery', background: 'Background', language: 'Language', order: 'App order',
    byUse: 'Most used first', manual: 'My order', scan: 'Scan with your phone to add photos, set your name and city, and arrange the apps.',
    connecting: 'Connecting…', ready: 'Ready to scan', phoneConnected: 'Phone connected', cantOpen: 'Could not open this app', cantInput: 'Could not open this input',
    photoFirst: 'Add a photo from your phone first', tomorrow: 'Tomorrow', rain: 'Rain', highLow: 'High / low °C',
    glow: 'Glow', night: 'Night', aurora: 'Aurora', sunset: 'Sunset', photo: 'My photo',
    clear: 'Clear', partly: 'Partly cloudy', overcast: 'Overcast', fog: 'Fog', snow: 'Snow', storm: 'Thunderstorm', drizzle: 'Drizzle', rainy: 'Rain',
    title: 'Customize my TV', choosePhoto: 'Choose a photo', name: 'Your name', save: 'Save', city: 'City for the weather', find: 'Find',
    apps: 'Apps: move, hide, or use your own picture', hide: 'Hide', show: 'Show', photoBtn: 'Photo', reset: 'Reset', up: 'Move earlier', down: 'Move later',
    connected: 'Connected to your TV', lost: 'Not connected. Keep Customize open on the TV. Retrying…', openTv: 'Open Customize on the TV and scan the QR code.',
    sending: 'Sending photo…', badPhoto: 'This photo could not be read', noCity: 'City not found', cityError: 'Could not search for the city',
    moveHint: 'Moving an app switches to “My order”.'
  }
};
export const textFor = lang => TEXT[lang] || TEXT.it;
