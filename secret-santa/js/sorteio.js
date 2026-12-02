"use strict";

/*
 * Esta parte decide quem tira quem, sem mostrar o resultado para quem organiza.
 *
 * O sorteio nasce de uma semente: um número secreto grande, guardado no
 * aparelho. A mesma semente e as mesmas pessoas sempre produzem o mesmo
 * sorteio. É por isso que dá para conferir depois. Quem guarda a semente
 * consegue refazer o sorteio e ver os pares: ela fica só no aparelho de quem
 * organiza, e o grupo combina que o organizador não olha. Para abrir a própria
 * mensagem, cada pessoa precisa da chave privada.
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
    module.exports = fabrica(require("./criptografia.js"));
  } else {
    raiz.Sorteio = fabrica(raiz.Criptografia);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Criptografia) {
  var MAX_TENTATIVAS = 10000;
  var MAX_NOME = 60;
  var REGRAS = ["ultima", "todas"];

  var PARAGRAFO_PADRAO =
    "Seu resultado está trancado com criptografia de chave pública: a sua mensagem foi trancada com a chave pública que você me mandou. O site não mostra o resultado a ninguém, e combinamos que eu não vou olhar. Essa chave pública pode ser enviada no grupo sem nenhum risco: ela só tranca, não abre nada. Só a sua chave privada, que ficou com você, destranca. Abra o link abaixo: se ele pedir uma chave, cole a sua chave privada e o nome aparece. Ninguém vê a resposta sem ela, e eu combinei de não olhar. Depois da troca, o código e os resultados ficam públicos para auditoria.";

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

  // A virada entra no texto cifrado: assim um link de outro ano, aberto com
  // a mesma chave, mostra a virada certa e não é confundido com o atual.
  // O nome tem no máximo MAX_NOME caracteres, para a carga caber no bloco fixo.
  function textoPlano(nome, virada) {
    return "AMIGO OCULTO " + virada + "\nVOCE TIROU: " + nome;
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
    return (
      "AMIGO OCULTO " +
      virada +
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
      if (mapaValido(mapa, proibidos, circular)) {
        return mapa;
      }
    }
    throw ErroSorteio(
      "Não existe sorteio válido com essas regras. Tente outra regra."
    );
  }

  async function resumoCarga(carga) {
    var octetos = new TextEncoder().encode(carga);
    return Criptografia.codificarBase32(
      await Criptografia.resumoSha256(octetos)
    );
  }

  // Tranca a mensagem de uma pessoa com a chave pública dela. É determinística
  // (a semente e o nome fixam a chave efêmera e o nonce), então a mensagem de
  // quem mandou a chave depois do sorteio sai igual à que sairia no sorteio.
  async function cifrarMensagem(opcoes) {
    if (!opcoes.chave) {
      throw ErroSorteio("Falta a chave pública de " + opcoes.nome + ".");
    }
    return Criptografia.criptografarPara({
      chavePublica: opcoes.chave,
      texto: textoPlano(opcoes.mapa[opcoes.nome], opcoes.virada),
      semente: opcoes.semente,
      nome: opcoes.nome
    });
  }

  // Faz o sorteio e tranca a mensagem de cada pessoa que já mandou a chave. Quem
  // ainda não mandou fica sem mensagem; ela é feita depois, com a mesma semente.
  // O mapa de quem tirou quem é devolvido para a tela montar as mensagens, mas
  // não é guardado.
  async function sortear(opcoes) {
    if (!opcoes.virada) {
      throw ErroSorteio("Falta a virada do sorteio.");
    }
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
      if (!chave && opcoes.permitirSemChave) {
        continue;
      }
      var carga = await cifrarMensagem({
        chave: chave,
        mapa: mapa,
        nome: nome,
        semente: opcoes.semente,
        virada: opcoes.virada
      });
      cargas[nome] = carga;
      resumos[nome] = await resumoCarga(carga);
    }

    return { mapa: mapa, cargas: cargas, resumos: resumos };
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
    PARAGRAFO_PADRAO: PARAGRAFO_PADRAO,
    ErroSorteio: ErroSorteio,
    MAX_NOME: MAX_NOME,
    normalizarNome: normalizarNome,
    textoPlano: textoPlano,
    viradaAtual: viradaAtual,
    viradaValida: viradaValida,
    montarLink: montarLink,
    montarMensagem: montarMensagem,
    selecionarMapas: selecionarMapas,
    paresProibidos: paresProibidos,
    derivarMapa: derivarMapa,
    contarSorteios: contarSorteios,
    cifrarMensagem: cifrarMensagem,
    sortear: sortear,
    resumoCarga: resumoCarga
  };
});
