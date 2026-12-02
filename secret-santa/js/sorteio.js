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
 * A regra é simples: ninguém tira a si mesmo, e o grupo escolhe se quer evitar
 * repetir pares da última edição cadastrada ou de todas as edições.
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
    var regra = opcoes.regra || "ultima";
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
      "Não existe sorteio válido com essas regras. Tente outra regra."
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
      if (!chave) {
        throw ErroSorteio("Falta a chave pública de " + nome + ".");
      }
      var carga = await Criptografia.criptografarPara({
        chavePublica: chave,
        texto: textoPlano(mapa[nome], opcoes.virada),
        semente: opcoes.semente,
        nome: nome
      });
      cargas[nome] = carga;
      resumos[nome] = await resumoCarga(carga);
    }

    return { mapa: mapa, cargas: cargas, resumos: resumos };
  }

  // Conta exatamente quantos sorteios completos existem. A conta é feita
  // colocando uma coluna por vez numa máscara de bits: cada pessoa (linha)
  // escolhe uma pessoa (coluna) ainda livre. O número de linhas já colocadas
  // é o número de bits ligados na máscara.
  //
  // Também conta quantas opções cada pessoa tem em pelo menos um sorteio
  // completo. Isso não é a mesma coisa que contar alvos permitidos: um alvo
  // pode existir na linha mas não fechar um sorteio completo.
  function contarSorteios(participantes, proibidos) {
    var nomes = (participantes || []).slice();
    var totalPessoas = nomes.length;
    if (new Set(nomes).size !== nomes.length) {
      return { exato: true, total: 0, porPessoa: nomes.map(function () { return 0; }) };
    }
    if (totalPessoas < 2) {
      return { exato: true, total: 0, porPessoa: nomes.map(function () { return 0; }) };
    }
    if (totalPessoas > 16) {
      return { exato: false, total: null, porPessoa: null };
    }

    var conjunto =
      proibidos instanceof Set ? proibidos : new Set(proibidos || []);
    var limite = 1 << totalPessoas;
    var bits = new Uint8Array(limite);
    var mascarasPorBits = [];
    var indiceBits;
    for (indiceBits = 0; indiceBits <= totalPessoas; indiceBits += 1) {
      mascarasPorBits.push([]);
    }
    var mascara;
    for (mascara = 0; mascara < limite; mascara += 1) {
      if (mascara > 0) {
        bits[mascara] = bits[mascara >> 1] + (mascara & 1);
      }
      mascarasPorBits[bits[mascara]].push(mascara);
    }

    // Caminho da esquerda: primeiras linhas já colocadas.
    var daEsquerda = new Float64Array(limite);
    daEsquerda[0] = 1;
    var linha;
    for (linha = 0; linha < totalPessoas; linha += 1) {
      var mascarasDaLinha = mascarasPorBits[linha];
      var posicaoMascara;
      for (posicaoMascara = 0; posicaoMascara < mascarasDaLinha.length; posicaoMascara += 1) {
        mascara = mascarasDaLinha[posicaoMascara];
        var valor = daEsquerda[mascara];
        if (!valor) {
          continue;
        }
        var nomeDaLinha = nomes[linha];
        var coluna;
        for (coluna = 0; coluna < totalPessoas; coluna += 1) {
          var bitColuna = 1 << coluna;
          if (mascara & bitColuna) {
            continue;
          }
          if (coluna === linha) {
            continue;
          }
          if (conjunto.has(nomeDaLinha + "\u0000" + nomes[coluna])) {
            continue;
          }
          daEsquerda[mascara | bitColuna] += valor;
        }
      }
    }

    var total = daEsquerda[limite - 1];

    // Caminho da direita: últimas linhas que ainda faltam colocar.
    var daDireita = new Float64Array(limite);
    daDireita[0] = 1;
    var tamanho;
    for (tamanho = 1; tamanho <= totalPessoas; tamanho += 1) {
      var mascarasDoTamanho = mascarasPorBits[tamanho];
      var posicaoDireita;
      for (posicaoDireita = 0; posicaoDireita < mascarasDoTamanho.length; posicaoDireita += 1) {
        var mascaraDireita = mascarasDoTamanho[posicaoDireita];
        var linhaDireita = totalPessoas - tamanho;
        var nomeDireita = nomes[linhaDireita];
        var somaDireita = 0;
        var colunaDireita;
        for (colunaDireita = 0; colunaDireita < totalPessoas; colunaDireita += 1) {
          var bitDireita = 1 << colunaDireita;
          if (!(mascaraDireita & bitDireita)) {
            continue;
          }
          if (colunaDireita === linhaDireita) {
            continue;
          }
          if (conjunto.has(nomeDireita + "\u0000" + nomes[colunaDireita])) {
            continue;
          }
          somaDireita += daDireita[mascaraDireita ^ bitDireita];
        }
        daDireita[mascaraDireita] = somaDireita;
      }
    }

    var porPessoa = new Array(totalPessoas);
    var pessoa;
    for (pessoa = 0; pessoa < totalPessoas; pessoa += 1) {
      var opcoes = 0;
      var alvo;
      for (alvo = 0; alvo < totalPessoas; alvo += 1) {
        if (pessoa === alvo) {
          continue;
        }
        if (conjunto.has(nomes[pessoa] + "\u0000" + nomes[alvo])) {
          continue;
        }
        var somaComAlvo = 0;
        var mascarasPessoa = mascarasPorBits[pessoa];
        var posicaoPessoa;
        for (posicaoPessoa = 0; posicaoPessoa < mascarasPessoa.length; posicaoPessoa += 1) {
          var mascaraPessoa = mascarasPessoa[posicaoPessoa];
          if (mascaraPessoa & (1 << alvo)) {
            continue;
          }
          var prefixo = daEsquerda[mascaraPessoa];
          if (!prefixo) {
            continue;
          }
          var restante =
            (limite - 1) ^ mascaraPessoa ^ (1 << alvo);
          var sufixo = daDireita[restante];
          if (sufixo) {
            somaComAlvo += prefixo * sufixo;
          }
        }
        if (somaComAlvo > 0) {
          opcoes += 1;
        }
      }
      porPessoa[pessoa] = opcoes;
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
    sortear: sortear,
    resumoCarga: resumoCarga
  };
});
