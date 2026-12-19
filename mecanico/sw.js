// O app do mecânico (/mecanico/) foi aposentado em 19/12/2026 (substituído pelo App DTCar, pasta app/).
// Este service worker só existe para o celular que ainda tem o antigo instalado: ele apaga as cópias
// "dtcar-mecanico-*", se desregistra e recarrega as abas, que passam a mostrar o aviso do index.html.
// Não toca nas cópias do sistema (dtcar-vNNN).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("dtcar-mecanico-")).map(k => caches.delete(k))))
    .then(() => self.registration.unregister())
    .then(() => self.clients.matchAll({ type: "window" }))
    .then(cs => cs.forEach(c => c.navigate(c.url).catch(() => {})))
));
