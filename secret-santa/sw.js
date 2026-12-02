"use strict";

/*
 * Este arquivo guarda os arquivos do site no aparelho para ele abrir sem
 * internet depois da primeira visita.
 *
 * Ele guarda só arquivos fixos: HTML, CSS, JavaScript, manifesto e ícones.
 * O que é pessoal (pessoas, chaves, sementes, mensagens) fica no localStorage
 * do navegador e no endereço depois do "#". Nada disso vai para a rede, então
 * o service worker não tem como guardar esses dados.
 */

// Ao publicar uma mudança nos arquivos do site, troque o número no fim desta
// linha. Assim o navegador percebe que existe uma versão nova e mostra o aviso
// para recarregar.
const VERSAO = "gerenciador-amigo-oculto-v20";
const CACHE = VERSAO;
const ARQUIVOS = [
  "./",
  "./index.html",
  "./css/estilo.css",
  "./js/criptografia.js",
  "./js/sorteio.js",
  "./js/transporte.js",
  "./js/estado.js",
  "./js/tela.js",
  "./manifest.webmanifest",
  "./icones/favicon.svg",
  "./icones/icone-192.png",
  "./icones/icone-512.png",
  "./icones/icone-maskable-192.png",
  "./icones/icone-maskable-512.png"
];

self.addEventListener("install", function (evento) {
  evento.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(ARQUIVOS);
    })
  );
});

self.addEventListener("activate", function (evento) {
  evento.waitUntil(
    caches
      .keys()
      .then(function (chaves) {
        return Promise.all(
          chaves
            .filter(function (chave) {
              return chave !== CACHE;
            })
            .map(function (chave) {
              return caches.delete(chave);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

self.addEventListener("message", function (evento) {
  if (evento.data && evento.data.tipo === "ATIVAR") {
    self.skipWaiting();
  }
});

function atualizarEmSegundoPlano(pedido, cache) {
  fetch(pedido)
    .then(function (resposta) {
      if (resposta && resposta.ok) {
        return cache.put(pedido, resposta.clone());
      }
      return null;
    })
    .catch(function () {
      return null;
    });
}

self.addEventListener("fetch", function (evento) {
  if (evento.request.method !== "GET") {
    return;
  }
  var destino = new URL(evento.request.url);
  if (destino.origin !== self.location.origin) {
    return;
  }

  evento.respondWith(
    caches.open(CACHE).then(function (cache) {
      return cache.match(evento.request).then(function (guardada) {
        if (guardada) {
          // Devolve rápido o que já está guardado e, sem atrapalhar a tela,
          // tenta baixar uma versão nova para a próxima visita.
          atualizarEmSegundoPlano(evento.request, cache);
          return guardada;
        }
        return fetch(evento.request)
          .then(function (resposta) {
            if (resposta && resposta.ok) {
              cache.put(evento.request, resposta.clone());
            }
            return resposta;
          })
          .catch(function () {
            if (evento.request.mode === "navigate") {
              return cache.match("./index.html");
            }
            throw new Error("Sem internet e sem cópia guardada.");
          });
      });
    })
  );
});
