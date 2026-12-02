"use strict";

/*
 * Esta parte decide quem tira quem, sem mostrar o resultado para quem organiza.
 *
 * O sorteio nasce de uma semente: um número secreto grande, guardado no
 * aparelho. A mesma semente e as mesmas pessoas sempre produzem o mesmo
 * sorteio. É por isso que dá para conferir depois. A semente não abre as
 * mensagens: para abrir, cada pessoa precisa da própria chave privada.
 *
 * A regra é simples: ninguém tira a si mesmo, e o grupo escolhe se quer evitar
 * repetir pares do ano anterior, de todos os anos, ou não se importar com isso.
 */

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica(require("./criptografia.js"));
  } else {
    raiz.Sorteio = fabrica(raiz.Criptografia);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Criptografia) {
  var MAX_TENTATIVAS = 10000;
  var REGRAS = ["ano-anterior", "todos", "nenhum"];

  var PARAGRAFO_PADRAO =
    "Seu resultado está trancado com criptografia de chave pública: a sua mensagem foi trancada com a chave que você me mandou, e nem eu consigo abrir. Só a sua chave privada, que ficou com você, destranca. Abra o link abaixo: se ele pedir uma chave, cole a sua chave privada e o nome aparece. Ninguém vê a resposta sem ela, nem eu. Depois da troca, o código e os resultados ficam públicos para auditoria.";

  function ErroSorteio(mensagem) {
    var erro = new Error(mensagem);
    erro.name = "ErroSorteio";
    erro.codigo = "sorteio-impossivel";
    return erro;
  }

  // Deixa o nome do jeito que o grupo usa: sem acento, em maiúsculas e com um
  // espaço só entre as palavras. "JOÃO" vira "JOAO".
  function normalizarNome(valor) {
    return String(valor === null || valor === undefined ? "" : valor)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9\s]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function textoPlano(nome) {
    return "VOCE TIROU: " + nome;
  }

  function montarLink(urlDoApp, carga) {
    var base = String(urlDoApp === null || urlDoApp === undefined ? "" : urlDoApp)
      .replace(/#.*$/, "")
      .replace(/\/+$/, "");
    return base + "#" + carga;
  }

  function montarMensagem(opcoes) {
    var ano = opcoes.ano;
    var paragrafo = opcoes.paragrafo || PARAGRAFO_PADRAO;
    var link = montarLink(opcoes.urlDoApp, opcoes.carga);
    return (
      "AMIGO OCULTO " +
      ano +
      "\n\n" +
      paragrafo +
      "\n\n" +
      "LINK\n" +
      link +
      "\n\n" +
      "O QUE FAZER\n" +
      "1. Abra o link.\n" +
      "2. Se a página pedir uma chave, cole a SUA chave privada, a que você salvou. Ela não sai do seu aparelho.\n"
    );
  }

  function compararOctetos(a, b) {
    var limite = Math.min(a.length, b.length);
    var indice;
    for (indice = 0; indice < limite; indice += 1) {
      if (a[indice] !== b[indice]) {
        return a[indice] - b[indice];
      }
    }
    return a.length - b.length;
  }

  function paresProibidos(regra, mapasAnteriores) {
    var proibidos = new Set();
    var ordenados = (mapasAnteriores || [])
      .slice()
      .sort(function (a, b) {
        return a.ano - b.ano;
      });
    var usados = [];
    if (regra === "ano-anterior") {
      if (ordenados.length > 0) {
        usados = [ordenados[ordenados.length - 1]];
      }
    } else if (regra === "todos") {
      usados = ordenados;
    }
    usados.forEach(function (item) {
      Object.keys(item.mapa).forEach(function (quem) {
        proibidos.add(quem + "\u0000" + item.mapa[quem]);
      });
    });
    return proibidos;
  }

  function mapaValido(mapa, proibidos) {
    var chaves = Object.keys(mapa);
    var alvos = chaves.map(function (nome) {
      return mapa[nome];
    });
    if (alvos.length !== new Set(alvos).size) {
      return false;
    }
    var indice;
    for (indice = 0; indice < chaves.length; indice += 1) {
      var quem = chaves[indice];
      var alvo = mapa[quem];
      if (quem === alvo) {
        return false;
      }
      if (proibidos.has(quem + "\u0000" + alvo)) {
        return false;
      }
    }
    return true;
  }

  // O HMAC transforma a semente e o nome num número diferente para cada
  // pessoa. Ordenar por esse número embaralha as pessoas de um jeito que
  // ninguém consegue prever sem a semente. Se a regra não permitir aquele
  // resultado, tentamos de novo com um número de tentativa diferente.
  async function derivarMapa(opcoes) {
    var semente = opcoes.semente;
    var participantes = (opcoes.participantes || []).slice();
    var regra = opcoes.regra || "ano-anterior";
    var mapasAnteriores = opcoes.mapasAnteriores || [];

    if (REGRAS.indexOf(regra) === -1) {
      throw ErroSorteio("A regra escolhida não existe.");
    }
    if (participantes.length < 2) {
      throw ErroSorteio("É preciso pelo menos 2 participantes para sortear.");
    }
    if (new Set(participantes).size !== participantes.length) {
      throw ErroSorteio("Há nomes repetidos na lista de participantes.");
    }

    var octetosSemente = Criptografia.hexParaOctetos(semente);
    if (octetosSemente.length !== 32) {
      throw ErroSorteio("A semente do sorteio está inválida.");
    }
    var proibidos = paresProibidos(regra, mapasAnteriores);
    var tentativa;

    for (tentativa = 0; tentativa < MAX_TENTATIVAS; tentativa += 1) {
      var resumos = await Promise.all(
        participantes.map(function (nome) {
          return Criptografia.hmacSha256(
            octetosSemente,
            tentativa + ":" + nome
          );
        })
      );
      var indices = participantes.map(function (_, indice) {
        return indice;
      });
      indices.sort(function (a, b) {
        var diferenca = compararOctetos(resumos[a], resumos[b]);
        if (diferenca !== 0) {
          return diferenca;
        }
        return participantes[a].localeCompare(participantes[b]);
      });
      var mapa = {};
      var indice;
      for (indice = 0; indice < participantes.length; indice += 1) {
        mapa[participantes[indice]] = participantes[indices[indice]];
      }
      if (mapaValido(mapa, proibidos)) {
        return mapa;
      }
    }
    throw ErroSorteio(
      "Não existe sorteio válido com essas regras. Tente outra regra ou outro ano."
    );
  }

  async function resumoCarga(carga) {
    var octetos = new TextEncoder().encode(carga);
    return Criptografia.codificarBase32(
      await Criptografia.resumoSha256(octetos)
    );
  }

  // Faz o sorteio e tranca a mensagem de cada pessoa. O mapa de quem tirou
  // quem é devolvido para a tela montar as mensagens, mas não é guardado.
  async function sortear(opcoes) {
    var mapa = await derivarMapa(opcoes);
    var cargas = {};
    var resumos = {};
    var indice;

    for (
      indice = 0;
      indice < opcoes.participantes.length;
      indice += 1
    ) {
      var nome = opcoes.participantes[indice];
      var chave = opcoes.chaves[nome];
      if (!chave) {
        throw ErroSorteio("Falta a chave pública de " + nome + ".");
      }
      var carga = await Criptografia.criptografarPara({
        chavePublica: chave,
        texto: textoPlano(mapa[nome]),
        semente: opcoes.semente,
        nome: nome
      });
      cargas[nome] = carga;
      resumos[nome] = await resumoCarga(carga);
    }

    return { mapa: mapa, cargas: cargas, resumos: resumos };
  }

  return {
    MAX_TENTATIVAS: MAX_TENTATIVAS,
    REGRAS: REGRAS,
    PARAGRAFO_PADRAO: PARAGRAFO_PADRAO,
    ErroSorteio: ErroSorteio,
    normalizarNome: normalizarNome,
    textoPlano: textoPlano,
    montarLink: montarLink,
    montarMensagem: montarMensagem,
    derivarMapa: derivarMapa,
    sortear: sortear,
    resumoCarga: resumoCarga
  };
});
