// Service worker: guarda a "casca" do app (o index.html, que já traz tudo junto — código e
// estilo) para ele conseguir abrir mesmo sem internet (sinal ruim no canteiro). Os dados de
// verdade (Supabase) nunca passam por aqui — isso é feito pelo próprio app, com a cópia que
// ele guarda no navegador (ver src/lib/cache.ts e src/lib/filaOffline.ts).
//
// 1797034577060 é trocado pelo build.mjs por um número que muda a cada publicação, para o celular
// trocar de cache sozinho quando uma versão nova é publicada.
const CACHE = "sgq-casca-__V__";
const CASCA = ["./", "./index.html", "./config.js", "./manifest.webmanifest", "./icone-192.png", "./icone-512.png"];
const FONTES = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (ev) => {
  self.skipWaiting();
  ev.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(CASCA))
      .catch(() => {}),
  );
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE && !n.startsWith("sgq-anexos")).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return; // deixa passar: gravações no Supabase (POST/PATCH/DELETE) nunca passam por aqui
  const url = new URL(req.url);
  const mesmaOrigem = url.origin === self.location.origin;
  if (!mesmaOrigem && !FONTES.includes(url.hostname)) return; // nunca mexe no Supabase (nem em nada de outro endereço)
  // Pedidos de dados nunca passam por aqui, mesmo no mesmo endereço (ex.: servidor de testes):
  // uma resposta guardada faria o app achar que tem conexão e ver dados velhos.
  if (mesmaOrigem && /^\/(rest|auth|storage|functions)\/v1\//.test(url.pathname)) return;
  if (mesmaOrigem && !/\.(png|svg|ico|webmanifest)$/.test(url.pathname) && req.mode !== "navigate" && !(url.pathname === "/" || url.pathname.endsWith("/index.html") || url.pathname.endsWith("/config.js"))) return;

  if (req.mode === "navigate" || (mesmaOrigem && (url.pathname === "/" || url.pathname.endsWith("/index.html") || url.pathname.endsWith("/config.js") || url.pathname.endsWith("/manifest.webmanifest")))) {
    // Casca do app: tenta a rede primeiro (para pegar uma versão nova assim que publicada);
    // se não conseguir (sem sinal), usa a cópia guardada — é o que deixa o app abrir offline.
    ev.respondWith(
      fetch(req)
        .then((resp) => {
          caches.open(CACHE).then((c) => c.put(req.mode === "navigate" ? "./" : req, resp.clone()));
          return resp;
        })
        .catch(() =>
          caches
            .match(req)
            .then((r) => r || caches.match("./"))
            .then((r) => r || new Response("Sem conexão e ainda sem nada guardado neste celular. Abra o sistema uma vez com internet.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } })),
        ),
    );
    return;
  }

  // Ícones e fontes: usa o que já tem guardado na hora (mais rápido) e atualiza por baixo dos panos.
  ev.respondWith(
    caches.match(req).then(
      (guardado) =>
        guardado ||
        fetch(req)
          .then((resp) => {
            caches.open(CACHE).then((c) => c.put(req, resp.clone()));
            return resp;
          })
          .catch(() => new Response("", { status: 504 })),
    ),
  );
});
