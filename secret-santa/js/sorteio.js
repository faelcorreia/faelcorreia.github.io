"use strict";

/*
 * Esta parte decide quem tira quem, sem mostrar o resultado para quem organiza.
 *
 * O sorteio nasce de uma semente: um número secreto grande, guardado no
 * aparelho. A mesma semente e as mesmas pessoas sempre produzem o mesmo
 * sorteio. É por isso que dá para conferir depois. Quem guarda a semente
 * consegue refazer o sorteio e ver os pares: ela fica só no aparelho de quem
 * organiza, e o grupo combina que o organizador não olha.
 *
 * Esta parte não sabe nada de chave pública, de mensagem nem de link: ela só
 * decide quem tira quem. Entregar o resultado a cada pessoa é do transporte.js,
 * que recebe o mapa pronto e tranca a mensagem com a chave dela.
 *
 * O embaralhamento é aleatório e sem filtro. Depois ele só é validado: ninguém
 * tira a si mesmo, nenhum par repete a última edição cadastrada e o resultado
 * forma um círculo único (A tira B, B tira C, ... e o último tira A). Se não
 * passar, sorteia de novo.
 *
 * A unidade do sorteio é a virada, que cobre dois anos. A virada 2026-2027,
 * por exemplo, é a confraternização de dezembro de 2026 e o começo de 2027.
 */

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica();
  } else {
    raiz.Sorteio = fabrica();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MAX_TENTATIVAS = 10000;
  var MAX_NOME = 60;
  var REGRAS = ["ultima", "todas"];

  function ErroSorteio(mensagem) {
    var erro = new Error(mensagem);
    erro.name = "ErroSorteio";
    erro.codigo = "sorteio-impossivel";
    return erro;
  }

  // Deixa o nome do jeito que o grupo usa: em maiúsculas, com acento, e com um
  // espaço só entre as palavras. "joão" vira "JOÃO".
  function normalizarNome(valor) {
    return String(valor === null || valor === undefined ? "" : valor)
      .normalize("NFC")
      .toLocaleUpperCase("pt-BR")
      .replace(/[^\p{L}\p{N}\s]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Diz qual é a virada de agora. De julho em diante, a virada é ano-ano+1;
  // de janeiro a junho, ainda é a virada que começou no ano anterior.
  function viradaAtual(data) {
    var referencia = data || new Date();
    var ano = referencia.getFullYear();
    var mes = referencia.getMonth() + 1;
    if (mes >= 7) {
      return ano + "-" + (ano + 1);
    }
    return ano - 1 + "-" + ano;
  }

  function viradaValida(valor) {
    return /^\d{4}-\d{4}$/.test(String(valor || ""));
  }

  // O sorteio só precisa de HMAC-SHA256 sobre a semente. Fica aqui, e não no
  // módulo de criptografia, para o sorteio não depender de nada de chaves.
  function hexParaOctetos(texto) {
    var limpo = String(texto === null || texto === undefined ? "" : texto)
      .replace(/\s+/g, "")
      .toLowerCase();
    if (!/^[0-9a-f]+$/.test(limpo) || limpo.length % 2 !== 0) {
      throw ErroSorteio("A semente do sorteio está inválida.");
    }
    var saida = new Uint8Array(limpo.length / 2);
    var indice;
    for (indice = 0; indice < saida.length; indice += 1) {
      saida[indice] = parseInt(limpo.slice(indice * 2, indice * 2 + 2), 16);
    }
    return saida;
  }

  async function hmacSha256(chave, mensagem) {
    var chaveImportada = await globalThis.crypto.subtle.importKey(
      "raw",
      chave,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    return new Uint8Array(
      await globalThis.crypto.subtle.sign(
        "HMAC",
        chaveImportada,
        new TextEncoder().encode(mensagem)
      )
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

  function selecionarMapas(regra, mapasAnteriores) {
    var ordenados = (mapasAnteriores || [])
      .slice()
      .sort(function (a, b) {
        return String(a.virada).localeCompare(String(b.virada));
      });
    if (regra === "ultima") {
      return ordenados.length > 0 ? [ordenados[ordenados.length - 1]] : [];
    }
    if (regra === "todas") {
      return ordenados;
    }
    return [];
  }

  function paresProibidos(regra, mapasAnteriores) {
    var proibidos = new Set();
    selecionarMapas(regra, mapasAnteriores).forEach(function (item) {
      Object.keys(item.mapa).forEach(function (quem) {
        proibidos.add(quem + "\u0000" + item.mapa[quem]);
      });
    });
    return proibidos;
  }

  // Um círculo só: seguindo "quem tira quem" a partir de qualquer pessoa, passa
  // por todo mundo antes de voltar ao começo.
  function mapaCircular(mapa) {
    var nomes = Object.keys(mapa);
    if (nomes.length === 0) {
      return false;
    }
    var atual = nomes[0];
    var passos = 0;
    do {
      atual = mapa[atual];
      passos += 1;
    } while (atual !== nomes[0] && passos <= nomes.length);
    return passos === nomes.length;
  }

  function mapaValido(mapa, proibidos, circular) {
    var chaves = Object.keys(mapa);
    var alvos = chaves.map(function (nome) {
      return mapa[nome];
    });
    if (alvos.length !== new Set(alvos).size) {
      return false;
    }
    if (circular && !mapaCircular(mapa)) {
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
  // resultado (ou se não fechar um círculo), tentamos de novo com um número de
  // tentativa diferente.
  async function derivarMapa(opcoes) {
    var semente = opcoes.semente;
    var participantes = (opcoes.participantes || []).slice();
    var regra = opcoes.regra || "ultima";
    var mapasAnteriores = opcoes.mapasAnteriores || [];
    var circular = opcoes.circular !== false;

    if (REGRAS.indexOf(regra) === -1) {
      throw ErroSorteio("A regra escolhida não existe.");
    }
    if (participantes.length < 2) {
      throw ErroSorteio("É preciso pelo menos 2 participantes para sortear.");
    }
    if (new Set(participantes).size !== participantes.length) {
      throw ErroSorteio("Há nomes repetidos na lista de participantes.");
    }

    var octetosSemente = hexParaOctetos(semente);
    if (octetosSemente.length !== 32) {
      throw ErroSorteio("A semente do sorteio está inválida.");
    }
    var proibidos = paresProibidos(regra, mapasAnteriores);
    var tentativa;

    for (tentativa = 0; tentativa < MAX_TENTATIVAS; tentativa += 1) {
      var resumos = await Promise.all(
        participantes.map(function (nome) {
          return hmacSha256(octetosSemente, tentativa + ":" + nome);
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
      if (mapaValido(mapa, proibidos, circular)) {
        return mapa;
      }
    }
    throw ErroSorteio(
      "Não existe sorteio válido com essas regras. Tente outra regra."
    );
  }

  // Faz o sorteio e devolve só quem tirou quem. Não recebe chave nem gera
  // mensagem: o mapa vai para o transporte.js, que cuida da entrega. O mapa não
  // é guardado; a semente basta para refazê-lo.
  async function sortear(opcoes) {
    if (!opcoes.virada) {
      throw ErroSorteio("Falta a virada do sorteio.");
    }
    return { mapa: await derivarMapa(opcoes) };
  }

  // Conta exatamente quantos sorteios válidos existem: círculos únicos que
  // passam por todas as pessoas sem usar um par proibido. A conta usa máscara de
  // bits: f[máscara][v] são os caminhos que saem da pessoa 0, passam pelas
  // pessoas da máscara e terminam em v; b[máscara][v] são os caminhos que saem
  // de v, passam pelas pessoas da máscara (sem a 0) e voltam para a 0.
  //
  // Também conta quantas opções cada pessoa tem em pelo menos um sorteio
  // válido: um alvo pode ser permitido e mesmo assim não fechar o círculo.
  function contarSorteios(participantes, proibidos) {
    var nomes = (participantes || []).slice();
    var n = nomes.length;
    var zeros = function () {
      return nomes.map(function () { return 0; });
    };
    if (new Set(nomes).size !== n || n < 2) {
      return { exato: true, total: 0, porPessoa: zeros() };
    }
    if (n > 16) {
      return { exato: false, total: null, porPessoa: null };
    }
    var conjunto =
      proibidos instanceof Set ? proibidos : new Set(proibidos || []);
    var ok = [];
    var i;
    var j;
    for (i = 0; i < n; i += 1) {
      ok.push([]);
      for (j = 0; j < n; j += 1) {
        ok[i].push(i !== j && !conjunto.has(nomes[i] + "\u0000" + nomes[j]));
      }
    }
    var limite = 1 << n;
    var cheia = limite - 1;
    var f = new Float64Array(limite * n);
    var b = new Float64Array(limite * n);
    var mascara;
    var v;
    var u;
    f[1 * n + 0] = 1;
    for (mascara = 1; mascara < limite; mascara += 2) {
      for (v = 0; v < n; v += 1) {
        var valorF = f[mascara * n + v];
        if (!valorF) {
          continue;
        }
        for (u = 1; u < n; u += 1) {
          if (!(mascara & (1 << u)) && ok[v][u]) {
            f[(mascara | (1 << u)) * n + u] += valorF;
          }
        }
      }
    }
    for (mascara = 2; mascara < limite; mascara += 2) {
      for (v = 1; v < n; v += 1) {
        if (!(mascara & (1 << v))) {
          continue;
        }
        var resto = mascara ^ (1 << v);
        if (resto === 0) {
          b[mascara * n + v] = ok[v][0] ? 1 : 0;
          continue;
        }
        var soma = 0;
        for (u = 1; u < n; u += 1) {
          if ((resto & (1 << u)) && ok[v][u]) {
            soma += b[resto * n + u];
          }
        }
        b[mascara * n + v] = soma;
      }
    }
    var total = 0;
    for (v = 1; v < n; v += 1) {
      if (ok[v][0]) {
        total += f[cheia * n + v];
      }
    }
    var porPessoa = zeros();
    var semZero = cheia ^ 1;
    for (i = 0; i < n; i += 1) {
      for (j = 0; j < n; j += 1) {
        if (!ok[i][j]) {
          continue;
        }
        var existe = false;
        if (i === 0) {
          existe = b[semZero * n + j] > 0;
        } else if (j === 0) {
          existe = f[cheia * n + i] > 0;
        } else {
          for (mascara = 1; mascara < limite && !existe; mascara += 2) {
            if (
              (mascara & (1 << i)) &&
              !(mascara & (1 << j)) &&
              f[mascara * n + i] > 0 &&
              b[(cheia ^ mascara) * n + j] > 0
            ) {
              existe = true;
            }
          }
        }
        if (existe) {
          porPessoa[i] += 1;
        }
      }
    }
    return { exato: true, total: total, porPessoa: porPessoa };
  }

  return {
    MAX_TENTATIVAS: MAX_TENTATIVAS,
    REGRAS: REGRAS,
    ErroSorteio: ErroSorteio,
    MAX_NOME: MAX_NOME,
    normalizarNome: normalizarNome,
    viradaAtual: viradaAtual,
    viradaValida: viradaValida,
    selecionarMapas: selecionarMapas,
    paresProibidos: paresProibidos,
    derivarMapa: derivarMapa,
    contarSorteios: contarSorteios,
    sortear: sortear
  };
});
