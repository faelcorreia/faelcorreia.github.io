"use strict";

/*
 * Esta parte entrega o resultado do sorteio a cada pessoa. É só transporte.
 *
 * Ela recebe o mapa de quem tirou quem (já decidido pelo sorteio.js), tranca a
 * mensagem de cada pessoa com a chave pública dela e monta o link e o texto
 * que o organizador envia. O sorteio não conhece nada daqui: trocar ou refazer
 * a chave de alguém muda só a mensagem dessa pessoa, nunca o sorteio.
 *
 * A mensagem de cada pessoa é determinística: a semente e o nome fixam a chave
 * efêmera e o nonce. Por isso refazer a mensagem com a mesma chave devolve a
 * mesma mensagem, e com uma chave nova devolve uma mensagem nova para o mesmo
 * resultado.
 */

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica(require("./criptografia.js"));
  } else {
    raiz.Transporte = fabrica(raiz.Criptografia);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Criptografia) {
  var PARAGRAFO_PADRAO =
    "É só abrir. Se o seu navegador já tiver a sua chave privada, o nome aparece na hora. Se não, ele pede: cola a chave privada que você salvou.";

  function ErroTransporte(mensagem) {
    var erro = new Error(mensagem);
    erro.name = "ErroTransporte";
    erro.codigo = "chave-ausente";
    return erro;
  }

  // A virada entra no texto cifrado: assim um link de outro ano, aberto com
  // a mesma chave, mostra a virada certa e não é confundido com o atual.
  // O nome tem no máximo Sorteio.MAX_NOME caracteres, para a carga caber no
  // bloco fixo.
  function textoPlano(nome, virada) {
    return "AMIGO OCULTO " + virada + "\nVOCE TIROU: " + nome;
  }

  function montarLink(urlDoApp, carga) {
    var base = String(urlDoApp === null || urlDoApp === undefined ? "" : urlDoApp)
      .replace(/#.*$/, "")
      .replace(/\/+$/, "");
    return base + "#" + carga;
  }

  function montarMensagem(opcoes) {
    var virada = opcoes.virada;
    var paragrafo = opcoes.paragrafo || PARAGRAFO_PADRAO;
    var link = montarLink(opcoes.urlDoApp, opcoes.carga);
    return "Oi! Seu amigo oculto de " + virada + " tá aqui:\n\n" + link + "\n\n" + paragrafo + "\n";
  }

  // Lê o texto que a mensagem abre e separa a virada do nome. Devolve null se
  // o texto não tiver o formato conhecido; a tela mostra o texto como veio.
  function lerTextoPlano(texto) {
    var achado = /^AMIGO OCULTO (\d{4}-\d{4})\nVOCE TIROU: (.+)$/.exec(String(texto));
    return achado ? { virada: achado[1], nome: achado[2] } : null;
  }

  async function resumoCarga(carga) {
    var octetos = new TextEncoder().encode(carga);
    return Criptografia.codificarBase32(
      await Criptografia.resumoSha256(octetos)
    );
  }

  // Tranca a mensagem de uma pessoa com a chave pública dela.
  async function cifrarMensagem(opcoes) {
    if (!opcoes.chave) {
      throw ErroTransporte("Falta a chave pública de " + opcoes.nome + ".");
    }
    return Criptografia.criptografarPara({
      chavePublica: opcoes.chave,
      texto: textoPlano(opcoes.mapa[opcoes.nome], opcoes.virada),
      semente: opcoes.semente,
      nome: opcoes.nome
    });
  }

  // Tranca a mensagem de cada pessoa que já tem chave. Quem ainda não mandou a
  // chave fica sem mensagem; ela é feita depois, com a mesma semente.
  async function cifrarMensagens(opcoes) {
    var cargas = {};
    var resumos = {};
    var indice;
    for (indice = 0; indice < opcoes.participantes.length; indice += 1) {
      var nome = opcoes.participantes[indice];
      var chave = opcoes.chaves[nome];
      if (!chave) {
        continue;
      }
      var carga = await cifrarMensagem({
        chave: chave,
        mapa: opcoes.mapa,
        nome: nome,
        semente: opcoes.semente,
        virada: opcoes.virada
      });
      cargas[nome] = carga;
      resumos[nome] = await resumoCarga(carga);
    }
    return { cargas: cargas, resumos: resumos };
  }

  return {
    PARAGRAFO_PADRAO: PARAGRAFO_PADRAO,
    ErroTransporte: ErroTransporte,
    textoPlano: textoPlano,
    lerTextoPlano: lerTextoPlano,
    montarLink: montarLink,
    montarMensagem: montarMensagem,
    resumoCarga: resumoCarga,
    cifrarMensagem: cifrarMensagem,
    cifrarMensagens: cifrarMensagens
  };
});
