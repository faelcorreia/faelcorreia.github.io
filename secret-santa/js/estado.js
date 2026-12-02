"use strict";

/*
 * Esta parte guarda as coisas no próprio aparelho.
 *
 * O grupo tem uma lista de pessoas e uma lista de edições. A edição é a
 * "virada": a confraternização que começa num ano e termina no outro, como
 * 2026-2027. A virada atual já nasce pronta para o sorteio e copia as pessoas
 * e as chaves do grupo. As edições passadas ficam como história: as que foram
 * sorteadas aqui e as que o organizador digitou à mão.
 *
 * O mapa de quem tirou quem NUNCA é guardado. Ficam só a semente, as pessoas,
 * as chaves públicas e as mensagens trancadas. Para conferir depois, a semente
 * e o histórico usado naquele dia refazem o mapa. A chave privada de quem
 * participa fica separada, porque ela é pessoal e não faz parte do backup.
 */

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica(
      require("./criptografia.js"),
      require("./sorteio.js"),
      require("./transporte.js")
    );
  } else {
    raiz.Estado = fabrica(raiz.Criptografia, raiz.Sorteio, raiz.Transporte);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (
  Criptografia,
  Sorteio,
  Transporte
) {
  var CHAVE_ARMAZENAMENTO = "relevador-amigo-oculto";
  var CHAVE_PARTICIPANTE = "relevador-amigo-oculto-chave";
  var CHAVE_SORTEADOR = "gerenciador-amigo-oculto-sorteador";
  var TIPO_BACKUP = "secret-santa-backup";
  var VERSAO = 1;
  var VERSAO_ESTADO = 2;
  var AVISO_BACKUP =
    "O backup contém todos os grupos: pessoas, chaves públicas, edições, mensagens, sementes trancadas e a chave de proteção do sorteador. Quem tiver o arquivo consegue abrir os sorteios fora do aplicativo e ver os pares, inclusive o organizador. Guarde com cuidado.";

  function ErroEstado(mensagem) {
    var erro = new Error(mensagem);
    erro.name = "ErroEstado";
    erro.codigo = "estado-invalido";
    return erro;
  }

  function exigir(condicao, mensagem) {
    if (!condicao) {
      throw new ErroEstado(mensagem);
    }
  }

  function clonar(valor) {
    return JSON.parse(JSON.stringify(valor));
  }

  function urlAtual() {
    try {
      if (typeof location !== "undefined" && location.href) {
        return String(location.href).split("#")[0];
      }
    } catch (erro) {
      return "";
    }
    return "";
  }

  function armazenamentoPadrao() {
    try {
      if (typeof localStorage !== "undefined") {
        return localStorage;
      }
    } catch (erro) {
      return null;
    }
    return null;
  }

  function viradaConsecutiva(virada) {
    if (!Sorteio.viradaValida(virada)) {
      return false;
    }
    var partes = String(virada).split("-").map(Number);
    return partes[1] === partes[0] + 1;
  }

  function normalizarChave(valor, nome, tipo) {
    if (valor === "" || valor === null || valor === undefined) {
      return "";
    }
    if (typeof valor !== "string") {
      throw new ErroEstado("A chave de " + nome + " não é um texto.");
    }
    var analise =
      tipo === "privada"
        ? Criptografia.analisarChavePrivada(valor)
        : Criptografia.analisarChavePublica(valor);
    if (!analise) {
      throw new ErroEstado(
        "A chave " + tipo + " de " + nome + " está inválida."
      );
    }
    return analise.base32;
  }

  function validarPessoas(pessoas) {
    exigir(Array.isArray(pessoas), "O backup não tem uma lista de pessoas.");
    var nomes = new Set();
    var chavesVistas = new Map();
    var resultado = [];
    pessoas.forEach(function (pessoa) {
      exigir(pessoa && typeof pessoa === "object", "O backup tem uma pessoa inválida.");
      var nome = Sorteio.normalizarNome(pessoa.nome);
      exigir(nome.length > 0, "O backup tem uma pessoa sem nome.");
      exigir(!nomes.has(nome), "O backup tem o nome " + nome + " repetido.");
      nomes.add(nome);
      var chave = normalizarChave(pessoa.chavePublica, nome, "pública");
      if (chave) {
        exigir(
          !chavesVistas.has(chave),
          "A mesma chave pública aparece para " +
            chavesVistas.get(chave) +
            " e " +
            nome +
            "."
        );
        chavesVistas.set(chave, nome);
      }
      resultado.push({ nome: nome, chavePublica: chave });
    });
    return resultado;
  }

  function validarPermutacaoPares(pares, contexto) {
    exigir(pares && typeof pares === "object", contexto + " não tem pares.");
    var doadores = Object.keys(pares);
    exigir(doadores.length > 0, contexto + " não tem nenhum par.");
    var alvos = [];
    doadores.forEach(function (doadorBruto) {
      var doador = Sorteio.normalizarNome(doadorBruto);
      var alvo = Sorteio.normalizarNome(pares[doadorBruto]);
      exigir(doador.length > 0, contexto + " tem um nome vazio.");
      exigir(alvo.length > 0, contexto + " tem um alvo vazio.");
      exigir(doador !== alvo, contexto + ": " + doador + " tira a si mesmo.");
      alvos.push(alvo);
    });
    exigir(
      new Set(alvos).size === alvos.length,
      contexto + " tem alguém sendo tirado mais de uma vez."
    );
    var conjuntoDoadores = new Set(doadores.map(Sorteio.normalizarNome));
    exigir(
      conjuntoDoadores.size === doadores.length,
      contexto + " tem nomes repetidos."
    );
    var conjuntoAlvos = new Set(alvos);
    conjuntoDoadores.forEach(function (nome) {
      exigir(
        conjuntoAlvos.has(nome),
        contexto + ": " + nome + " não é tirado por ninguém."
      );
    });
    conjuntoAlvos.forEach(function (nome) {
      exigir(
        conjuntoDoadores.has(nome),
        contexto + ": " + nome + " não tira ninguém."
      );
    });
    var normalizado = {};
    doadores.forEach(function (doadorBruto) {
      normalizado[Sorteio.normalizarNome(doadorBruto)] = Sorteio.normalizarNome(
        pares[doadorBruto]
      );
    });
    return normalizado;
  }

  function validarEdicao(chave, dados) {
    var virada = String(chave);
    exigir(
      viradaConsecutiva(virada),
      "A virada " + virada + " não está no formato 2026-2027."
    );
    exigir(dados && typeof dados === "object", "A edição " + virada + " está vazia.");
    if (dados.virada !== undefined) {
      exigir(
        String(dados.virada) === virada,
        "A edição " + virada + " tem outra virada dentro."
      );
    }

    exigir(
      Array.isArray(dados.participantes),
      "A edição " + virada + " não tem participantes."
    );
    var participantes = [];
    var vistos = new Set();
    dados.participantes.forEach(function (valor) {
      var nome = Sorteio.normalizarNome(valor);
      exigir(nome.length > 0, "A edição " + virada + " tem um nome vazio.");
      exigir(
        !vistos.has(nome),
        "A edição " + virada + " tem o nome " + nome + " repetido."
      );
      vistos.add(nome);
      participantes.push(nome);
    });

    exigir(
      dados.chaves && typeof dados.chaves === "object",
      "A edição " + virada + " não tem as chaves públicas."
    );
    var chaves = {};
    var chavesVistas = new Map();
    Object.keys(dados.chaves).forEach(function (nomeBruto) {
      var nome = Sorteio.normalizarNome(nomeBruto);
      exigir(
        vistos.has(nome),
        "A edição " + virada + " tem chave para quem não participa: " + nome
      );
      var chave = normalizarChave(dados.chaves[nomeBruto], nome, "pública");
      if (chave) {
        exigir(
          !chavesVistas.has(chave),
          "A mesma chave pública aparece para " +
            chavesVistas.get(chave) +
            " e " +
            nome +
            " na edição " +
            virada +
            "."
        );
        chavesVistas.set(chave, nome);
      }
      chaves[nome] = chave;
    });

    var regra = dados.regra || "ultima";
    exigir(
      Sorteio.REGRAS.indexOf(regra) !== -1,
      "A edição " + virada + " tem uma regra inválida."
    );

    var semente = dados.semente || "";
    var sementeTrancada = dados.sementeTrancada || "";
    var sorteadoEm = dados.sorteadoEm || "";
    var payloads = dados.payloads || {};
    var historicoUsado = dados.historicoUsado || {};
    exigir(
      typeof semente === "string" &&
        typeof sementeTrancada === "string" &&
        typeof sorteadoEm === "string",
      "A edição " + virada + " tem dados de sorteio inválidos."
    );
    exigir(
      payloads && typeof payloads === "object",
      "A edição " + virada + " tem uma lista de mensagens inválida."
    );
    exigir(
      historicoUsado && typeof historicoUsado === "object",
      "A edição " + virada + " tem um histórico inválido."
    );

    var mensagens = {};
    Object.keys(payloads).forEach(function (nomeBruto) {
      var nome = Sorteio.normalizarNome(nomeBruto);
      exigir(
        vistos.has(nome),
        "A edição " + virada + " tem mensagem para quem não participa: " + nome
      );
      var carga = payloads[nomeBruto];
      exigir(
        typeof carga === "string",
        "A mensagem de " + nome + " na edição " + virada + " não é um texto."
      );
      try {
        exigir(
          Criptografia.decodificarBase32(carga).length >= 60,
          "A mensagem de " + nome + " na edição " + virada + " está incompleta."
        );
      } catch (erro) {
        throw new ErroEstado(
          "A mensagem de " + nome + " na edição " + virada + " está inválida."
        );
      }
      mensagens[nome] = carga;
    });

    var historicoNormalizado = {};
    Object.keys(historicoUsado).forEach(function (viradaHistorico) {
      exigir(
        viradaConsecutiva(viradaHistorico) && viradaHistorico < virada,
        "A edição " + virada + " tem um histórico com virada inválida."
      );
      historicoNormalizado[viradaHistorico] = validarPermutacaoPares(
        historicoUsado[viradaHistorico],
        "O histórico " + viradaHistorico
      );
    });

    var desenhado =
      semente.length > 0 || sementeTrancada.length > 0 || sorteadoEm.length > 0;
    if (!desenhado) {
      exigir(
        Object.keys(mensagens).length === 0,
        "A edição " + virada + " tem mensagens sem ter sido sorteada."
      );
      exigir(
        Object.keys(historicoNormalizado).length === 0,
        "A edição " + virada + " tem histórico sem ter sido sorteada."
      );
      payloads = {};
    } else {
      if (sementeTrancada.length > 0) {
        exigir(
          semente.length === 0,
          "A edição " + virada + " tem a semente em claro e trancada ao mesmo tempo."
        );
        try {
          exigir(
            Criptografia.decodificarBase32(sementeTrancada).length >= 28,
            "A semente trancada da edição " + virada + " está incompleta."
          );
        } catch (erro) {
          throw new ErroEstado(
            "A semente trancada da edição " + virada + " é inválida."
          );
        }
      } else {
        exigir(
          semente.length === 64,
          "A semente da edição " + virada + " não tem 64 caracteres hex."
        );
        try {
          exigir(
            Criptografia.hexParaOctetos(semente).length === 32,
            "A semente da edição " + virada + " é inválida."
          );
        } catch (erro) {
          throw new ErroEstado("A semente da edição " + virada + " é inválida.");
        }
      }
      exigir(
        sorteadoEm.length > 0,
        "A edição " + virada + " não tem a data do sorteio."
      );
      // Quem não mandou a chave até o sorteio fica sem mensagem; ela sai depois.
      participantes.forEach(function (nome) {
        if (typeof mensagens[nome] === "string") {
          exigir(
            chaves[nome] && chaves[nome].length > 0,
            "Falta a chave pública de " + nome + " na edição " + virada + "."
          );
        }
      });
      payloads = mensagens;
    }

    return {
      virada: virada,
      participantes: participantes,
      chaves: chaves,
      regra: regra,
      circular: dados.circular === true,
      semente: semente,
      sementeTrancada: sementeTrancada,
      payloads: payloads,
      sorteadoEm: sorteadoEm,
      historicoUsado: historicoNormalizado
    };
  }

  function validarManual(chave, dados) {
    var virada = String(chave);
    exigir(
      viradaConsecutiva(virada),
      "A virada " + virada + " não está no formato 2026-2027."
    );
    exigir(dados && typeof dados === "object", "A edição manual " + virada + " está vazia.");
    if (dados.virada !== undefined) {
      exigir(
        String(dados.virada) === virada,
        "A edição manual " + virada + " tem outra virada dentro."
      );
    }
    return {
      virada: virada,
      pares: validarPermutacaoPares(
        dados.pares,
        "A edição manual " + virada
      )
    };
  }

  function validarAmigoOculto(dados) {
    exigir(dados && typeof dados === "object", "O backup não tem um grupo.");
    exigir(typeof dados.nome === "string", "O grupo não tem nome.");
    exigir(dados.edicoes && typeof dados.edicoes === "object", "O backup não tem edições.");
    exigir(
      dados.historicoManual && typeof dados.historicoManual === "object",
      "O backup não tem histórico manual."
    );
    var pessoas = validarPessoas(dados.pessoas || []);
    var edicoes = {};
    Object.keys(dados.edicoes).forEach(function (chave) {
      edicoes[String(chave)] = validarEdicao(chave, dados.edicoes[chave]);
    });
    var historicoManual = {};
    Object.keys(dados.historicoManual).forEach(function (chave) {
      exigir(
        !edicoes[chave],
        "A virada " + chave + " aparece como edição do app e como histórico manual."
      );
      historicoManual[String(chave)] = validarManual(
        chave,
        dados.historicoManual[chave]
      );
    });
    return {
      nome: dados.nome,
      pessoas: pessoas,
      edicoes: edicoes,
      historicoManual: historicoManual
    };
  }

  function novoIdDeGrupo(existentes) {
    var id;
    do {
      id =
        "g" +
        Date.now().toString(36) +
        Math.floor(Math.random() * 46656).toString(36);
    } while (existentes && existentes[id]);
    return id;
  }

  function normalizarNomeDeGrupo(nome) {
    return String(nome === null || nome === undefined ? "" : nome)
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleUpperCase("pt-BR")
      .slice(0, 60);
  }

  // "amigoOculto" é sempre o grupo ativo. Fica de fora do JSON (não enumerável):
  // o que vai para o armazenamento é só "grupos" e "ativo".
  function montarEstado(grupos, ativo) {
    var estado = { versao: VERSAO_ESTADO, ativo: ativo, grupos: grupos };
    Object.defineProperty(estado, "amigoOculto", {
      enumerable: false,
      get: function () {
        return estado.grupos[estado.ativo];
      }
    });
    return estado;
  }

  function validarEstado(dados) {
    exigir(dados && typeof dados === "object", "O arquivo não tem dados.");
    if (dados.versao === VERSAO) {
      var id = novoIdDeGrupo();
      var unico = {};
      unico[id] = validarAmigoOculto(dados.amigoOculto);
      unico[id].nome = normalizarNomeDeGrupo(unico[id].nome) || "MEU GRUPO";
      return montarEstado(unico, id);
    }
    exigir(dados.versao === VERSAO_ESTADO, "A versão do arquivo não é compatível.");
    exigir(
      dados.grupos && typeof dados.grupos === "object",
      "O arquivo não tem grupos."
    );
    var ids = Object.keys(dados.grupos);
    exigir(ids.length > 0, "O arquivo não tem nenhum grupo.");
    var grupos = {};
    var nomes = new Set();
    ids.forEach(function (idGrupo) {
      var grupo = validarAmigoOculto(dados.grupos[idGrupo]);
      grupo.nome = normalizarNomeDeGrupo(grupo.nome) || "GRUPO";
      exigir(!nomes.has(grupo.nome), "Há dois grupos com o nome " + grupo.nome + ".");
      nomes.add(grupo.nome);
      grupos[idGrupo] = grupo;
    });
    var ativo = grupos[dados.ativo] ? dados.ativo : ids[0];
    return montarEstado(grupos, ativo);
  }

  function novaEdicao(virada, amigo) {
    var participantes = [];
    var chaves = {};
    amigo.pessoas.forEach(function (pessoa) {
      participantes.push(pessoa.nome);
      if (pessoa.chavePublica) {
        chaves[pessoa.nome] = pessoa.chavePublica;
      }
    });
    return {
      virada: virada,
      participantes: participantes,
      chaves: chaves,
      regra: "ultima",
      semente: "",
      sementeTrancada: "",
      payloads: {},
      sorteadoEm: "",
      historicoUsado: {}
    };
  }

  function garantirEdicaoAtual(estado, data) {
    return garantirEdicaoDoGrupo(estado.amigoOculto, data);
  }

  function garantirEdicoes(estado, data) {
    Object.keys(estado.grupos).forEach(function (id) {
      garantirEdicaoDoGrupo(estado.grupos[id], data);
    });
  }

  function garantirEdicaoDoGrupo(amigo, data) {
    var virada = Sorteio.viradaAtual(data);
    Object.keys(amigo.edicoes).forEach(function (outra) {
      if (outra < virada && !amigo.edicoes[outra].sorteadoEm) {
        delete amigo.edicoes[outra];
      }
    });
    if (!amigo.edicoes[virada]) {
      amigo.edicoes[virada] = novaEdicao(virada, amigo);
    }
    var atual = amigo.edicoes[virada];
    atual.virada = virada;
    if (!atual.sorteadoEm) {
      var participantes = [];
      var chaves = {};
      amigo.pessoas.forEach(function (pessoa) {
        participantes.push(pessoa.nome);
        if (pessoa.chavePublica) {
          chaves[pessoa.nome] = pessoa.chavePublica;
        }
      });
      atual.participantes = participantes;
      atual.chaves = chaves;
      atual.regra = "ultima";
      atual.semente = "";
      atual.sementeTrancada = "";
      atual.payloads = {};
      atual.sorteadoEm = "";
      atual.historicoUsado = {};
    }
    return atual;
  }

  function grupoVazio(nome) {
    return {
      nome: nome || "MEU GRUPO",
      pessoas: [],
      edicoes: {},
      historicoManual: {}
    };
  }

  function estadoVazio(data) {
    var id = novoIdDeGrupo();
    var grupos = {};
    grupos[id] = grupoVazio();
    var estado = montarEstado(grupos, id);
    garantirEdicoes(estado, data);
    return estado;
  }

  function carregar(armazenamento, data) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return estadoVazio(data);
    }
    try {
      var bruto = arm.getItem(CHAVE_ARMAZENAMENTO);
      if (!bruto) {
        var vazio = estadoVazio(data);
        salvar(vazio, arm);
        return vazio;
      }
      var estado = validarEstado(JSON.parse(bruto));
      garantirEdicoes(estado, data);
      salvar(estado, arm);
      return estado;
    } catch (erro) {
      // Dado que não abre nunca é jogado fora em silêncio: fica uma cópia e o
      // app avisa. Sem isso, o próximo salvamento apagaria o que existia.
      var vazio = estadoVazio(data);
      var copiado = false;
      try {
        var original = arm.getItem(CHAVE_ARMAZENAMENTO);
        if (original) {
          arm.setItem(CHAVE_ARMAZENAMENTO + "-recuperavel", original);
          copiado = arm.getItem(CHAVE_ARMAZENAMENTO + "-recuperavel") === original;
          Object.defineProperty(vazio, "dadosNaoAbriram", {
            enumerable: false,
            value: true
          });
          Object.defineProperty(vazio, "copiaGuardada", {
            enumerable: false,
            value: copiado
          });
        }
      } catch (erro2) {
        // sem armazenamento, não há o que guardar
      }
      return vazio;
    }
  }

  function salvar(estado, armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return false;
    }
    try {
      var texto = JSON.stringify(estado);
      arm.setItem(CHAVE_ARMAZENAMENTO, texto);
      // Só vale como salvo se der para ler de volta: alguns navegadores (aba
      // anônima, armazenamento bloqueado) aceitam gravar e não guardam nada.
      return arm.getItem(CHAVE_ARMAZENAMENTO) === texto;
    } catch (erro) {
      return false;
    }
  }

  // Diz se este navegador guarda dados de verdade. Grava e apaga uma chave de
  // teste, sem tocar nos dados do app.
  function armazenamentoFunciona(armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return false;
    }
    try {
      var chaveTeste = CHAVE_ARMAZENAMENTO + "-teste";
      arm.setItem(chaveTeste, "ok");
      var lido = arm.getItem(chaveTeste);
      arm.removeItem(chaveTeste);
      return lido === "ok";
    } catch (erro) {
      return false;
    }
  }

  function limpar(armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return false;
    }
    try {
      arm.removeItem(CHAVE_ARMAZENAMENTO);
      return true;
    } catch (erro) {
      return false;
    }
  }

  function carregarChaveParticular(armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return null;
    }
    try {
      var bruto = arm.getItem(CHAVE_PARTICIPANTE);
      if (!bruto) {
        return null;
      }
      var dados = JSON.parse(bruto);
      if (!dados || dados.versao !== VERSAO) {
        return null;
      }
      var publica = normalizarChave(dados.publica, "você", "pública");
      var privada = normalizarChave(dados.privada, "você", "privada");
      if (!publica || !privada) {
        return null;
      }
      return {
        versao: VERSAO,
        publica: publica,
        privada: privada,
        impressao: String(dados.impressao || "")
      };
    } catch (erro) {
      return null;
    }
  }

  function salvarChaveParticular(dados, armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return false;
    }
    try {
      var publica = normalizarChave(dados.publica, "você", "pública");
      var privada = normalizarChave(dados.privada, "você", "privada");
      if (!publica || !privada) {
        return false;
      }
      arm.setItem(
        CHAVE_PARTICIPANTE,
        JSON.stringify({
          versao: VERSAO,
          publica: publica,
          privada: privada,
          impressao: String(dados.impressao || "")
        })
      );
      return true;
    } catch (erro) {
      return false;
    }
  }

  // Chave de proteção do sorteador: fica só neste navegador, fora do estado.
  function carregarChaveSorteador(armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return null;
    }
    try {
      return Criptografia.analisarChaveSorteador(arm.getItem(CHAVE_SORTEADOR) || "");
    } catch (erro) {
      return null;
    }
  }

  function salvarChaveSorteador(chave, armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    var limpa = Criptografia.analisarChaveSorteador(chave);
    if (!arm || !limpa) {
      return false;
    }
    try {
      arm.setItem(CHAVE_SORTEADOR, limpa);
      return true;
    } catch (erro) {
      return false;
    }
  }

  // Devolve a chave guardada; se ainda não existe, gera e guarda uma.
  function garantirChaveSorteador(armazenamento) {
    var existente = carregarChaveSorteador(armazenamento);
    if (existente) {
      return existente;
    }
    var nova = Criptografia.gerarChaveSorteador();
    exigir(
      salvarChaveSorteador(nova, armazenamento),
      "Não deu para guardar a chave de proteção neste navegador."
    );
    return nova;
  }

  function limparChaveParticular(armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return false;
    }
    try {
      arm.removeItem(CHAVE_PARTICIPANTE);
      return true;
    } catch (erro) {
      return false;
    }
  }

  function adicionarPessoa(estado, nome) {
    var amigo = estado.amigoOculto;
    var normalizado = Sorteio.normalizarNome(nome);
    exigir(normalizado.length > 0, "Digite um nome.");
    exigir(
      normalizado.length <= Sorteio.MAX_NOME,
      "O nome pode ter no máximo " + Sorteio.MAX_NOME + " caracteres."
    );
    exigir(
      !amigo.pessoas.some(function (pessoa) {
        return pessoa.nome === normalizado;
      }),
      "A pessoa " + normalizado + " já está no grupo."
    );
    var pessoa = { nome: normalizado, chavePublica: "" };
    amigo.pessoas.push(pessoa);
    garantirEdicaoAtual(estado);
    return pessoa;
  }

  function removerPessoa(estado, nome) {
    var amigo = estado.amigoOculto;
    var antes = amigo.pessoas.length;
    amigo.pessoas = amigo.pessoas.filter(function (pessoa) {
      return pessoa.nome !== nome;
    });
    garantirEdicaoAtual(estado);
    return amigo.pessoas.length !== antes;
  }

  function outraPessoaComChave(chaves, nome, chave) {
    var achou = "";
    Object.keys(chaves).some(function (outro) {
      if (outro !== nome && chaves[outro] === chave) {
        achou = outro;
        return true;
      }
      return false;
    });
    return achou;
  }

  // Confere que o que foi colado é uma chave PÚBLICA e diz com todas as letras
  // quando é outra coisa. Colar a privada aqui entrega o segredo da pessoa ao
  // organizador, então o aviso manda gerar um par novo.
  function exigirChavePublica(chave) {
    var tipo = Criptografia.classificarChave(chave);
    exigir(
      tipo !== "privada",
      "Essa é a chave PRIVADA, e ela nunca vai aqui. Aqui só entra a chave PÚBLICA (52 caracteres). Como a privada foi colada, apague-a e peça um par novo de chaves."
    );
    var analise = Criptografia.analisarChavePublica(chave);
    exigir(
      analise,
      "Chave pública inválida. Confira se copiou os 52 caracteres, sem cortar nem acrescentar nada."
    );
    return analise;
  }

  function atualizarChavePessoa(estado, nome, chave) {
    var amigo = estado.amigoOculto;
    var pessoa = amigo.pessoas.find(function (item) {
      return item.nome === nome;
    });
    exigir(pessoa, "A pessoa " + nome + " não está no grupo.");
    if (String(chave || "").trim() === "") {
      pessoa.chavePublica = "";
      garantirEdicaoAtual(estado);
      return "";
    }
    var analise = exigirChavePublica(chave);
    var chaves = {};
    amigo.pessoas.forEach(function (item) {
      if (item.chavePublica) {
        chaves[item.nome] = item.chavePublica;
      }
    });
    var repetida = outraPessoaComChave(chaves, nome, analise.base32);
    exigir(
      !repetida,
      "Essa chave já está cadastrada para " +
        repetida +
        ". A mesma chave não pode ser usada por duas pessoas."
    );
    pessoa.chavePublica = analise.base32;
    garantirEdicaoAtual(estado);
    return analise.base32;
  }

  function obterEdicao(estado, virada) {
    return estado.amigoOculto.edicoes[String(virada)] || null;
  }

  function listarEdicoes(estado, data) {
    var amigo = estado.amigoOculto;
    var virada = Sorteio.viradaAtual(data);
    garantirEdicaoAtual(estado, data);
    var passadas = Object.keys(amigo.edicoes)
      .filter(function (chave) {
        return chave < virada && amigo.edicoes[chave].sorteadoEm;
      })
      .sort()
      .reverse()
      .map(function (chave) {
        return amigo.edicoes[chave];
      });
    var manuais = Object.keys(amigo.historicoManual)
      .sort()
      .reverse()
      .map(function (chave) {
        return amigo.historicoManual[chave];
      });
    return {
      virada: virada,
      atual: amigo.edicoes[virada],
      passadas: passadas,
      manuais: manuais
    };
  }

  function atualizarRegraDaEdicao(edicao, regra) {
    exigir(!edicao.sorteadoEm, "Edição sorteada não pode mudar a regra.");
    exigir(
      Sorteio.REGRAS.indexOf(regra) !== -1,
      "A regra escolhida não existe."
    );
    edicao.regra = regra;
    return edicao;
  }

  async function statusDeChaves(nomes, chaves) {
    var resultado = [];
    var indice;
    for (indice = 0; indice < nomes.length; indice += 1) {
      var nome = nomes[indice];
      var analise = Criptografia.analisarChavePublica(chaves[nome] || "");
      if (!analise) {
        resultado.push({
          nome: nome,
          recebida: false,
          chave: "",
          impressao: ""
        });
        continue;
      }
      resultado.push({
        nome: nome,
        recebida: true,
        chave: analise.base32,
        impressao: await Criptografia.impressaoDigital(analise.bruta)
      });
    }
    return resultado;
  }

  function statusChavesDoGrupo(amigo) {
    var chaves = {};
    amigo.pessoas.forEach(function (pessoa) {
      chaves[pessoa.nome] = pessoa.chavePublica;
    });
    return statusDeChaves(
      amigo.pessoas.map(function (pessoa) {
        return pessoa.nome;
      }),
      chaves
    );
  }

  function statusChavesDaEdicao(edicao) {
    return statusDeChaves(edicao.participantes, edicao.chaves);
  }

  function podeSortear(edicao) {
    if (edicao.participantes.length < 2) {
      return {
        ok: false,
        motivo: "É preciso pelo menos 2 participantes para sortear."
      };
    }
    if (Sorteio.REGRAS.indexOf(edicao.regra) === -1) {
      return {
        ok: false,
        motivo: "Escolha uma regra de repetição."
      };
    }
    // Chave pública não entra aqui: o sorteio não depende dela. Quem ainda não
    // mandou a chave fica sem mensagem, e ela sai depois (ver gerarMensagem).
    return { ok: true, motivo: "" };
  }

  function separarLinhaDePares(linha) {
    var match = linha.match(/^(.+?)\s+tirou\s+(.+)$/i);
    if (match) {
      return [match[1], match[2]];
    }
    if (linha.indexOf("->") !== -1) {
      var partesSeta = linha.split("->");
      if (partesSeta.length !== 2) {
        throw new ErroEstado("Use um par por linha, com um único ->.");
      }
      return [partesSeta[0], partesSeta[1]];
    }
    if (linha.indexOf(":") !== -1) {
      var posicaoDoisPontos = linha.indexOf(":");
      return [linha.slice(0, posicaoDoisPontos), linha.slice(posicaoDoisPontos + 1)];
    }
    if (linha.indexOf(",") !== -1) {
      var posicaoVirgula = linha.indexOf(",");
      return [linha.slice(0, posicaoVirgula), linha.slice(posicaoVirgula + 1)];
    }
    var tokens = linha.split(/\s+/);
    if (tokens.length !== 2) {
      throw new ErroEstado(
        "Use duas pessoas por linha, separadas por ->, :, vírgula, 'tirou' ou um espaço."
      );
    }
    return [tokens[0], tokens[1]];
  }

  function analisarParesHistoricos(texto, participantes) {
    var permitidos = new Set(participantes || []);
    var pares = {};
    var alvos = new Set();
    var linhas = String(texto || "").split(/\r?\n/);
    var numeroLinha;
    for (numeroLinha = 0; numeroLinha < linhas.length; numeroLinha += 1) {
      var linha = linhas[numeroLinha].trim();
      if (!linha || linha.charAt(0) === "#") {
        continue;
      }
      var numero = numeroLinha + 1;
      var partes;
      try {
        partes = separarLinhaDePares(linha);
      } catch (erro) {
        throw new ErroEstado("Linha " + numero + ": " + erro.message);
      }
      var doador = Sorteio.normalizarNome(partes[0]);
      var alvo = Sorteio.normalizarNome(partes[1]);
      if (!doador || !alvo) {
        throw new ErroEstado("Linha " + numero + ": faltou um dos nomes.");
      }
      if (!permitidos.has(doador)) {
        throw new ErroEstado(
          "Linha " + numero + ": nome desconhecido no grupo: " + doador + "."
        );
      }
      if (!permitidos.has(alvo)) {
        throw new ErroEstado(
          "Linha " + numero + ": nome desconhecido no grupo: " + alvo + "."
        );
      }
      if (doador === alvo) {
        throw new ErroEstado(
          "Linha " + numero + ": " + doador + " não pode tirar a si mesmo."
        );
      }
      if (pares[doador]) {
        throw new ErroEstado(
          "Linha " + numero + ": " + doador + " aparece mais de uma vez."
        );
      }
      if (alvos.has(alvo)) {
        throw new ErroEstado(
          "Linha " + numero + ": " + alvo + " é tirado por mais de uma pessoa."
        );
      }
      pares[doador] = alvo;
      alvos.add(alvo);
    }
    if (Object.keys(pares).length === 0) {
      throw new ErroEstado("Cole pelo menos um par da edição passada.");
    }
    var conjuntoDoadores = new Set(Object.keys(pares));
    conjuntoDoadores.forEach(function (nome) {
      if (!alvos.has(nome)) {
        throw new ErroEstado(
          "Os pares não formam uma volta completa: " + nome + " não é tirado por ninguém."
        );
      }
    });
    alvos.forEach(function (nome) {
      if (!conjuntoDoadores.has(nome)) {
        throw new ErroEstado(
          "Os pares não formam uma volta completa: " + nome + " não tira ninguém."
        );
      }
    });
    return pares;
  }

  function formatarParesHistoricos(pares) {
    return Object.keys(pares || {})
      .sort()
      .map(function (nome) {
        return nome + " -> " + pares[nome];
      })
      .join("\n");
  }

  function validarViradaPassada(virada, data) {
    var atual = Sorteio.viradaAtual(data);
    exigir(
      viradaConsecutiva(virada),
      "Use o formato 2025-2026 para a edição passada."
    );
    exigir(
      virada < atual,
      "A edição passada precisa ser antes da virada atual (" + atual + ")."
    );
    return atual;
  }

  function adicionarHistoricoManual(estado, virada, texto, data) {
    var amigo = estado.amigoOculto;
    var normalizada = String(virada || "").trim();
    exigir(
      !amigo.edicoes[normalizada],
      "A virada " + normalizada + " já está cadastrada no app."
    );
    validarViradaPassada(normalizada, data);
    exigir(
      !amigo.historicoManual[normalizada],
      "A edição passada " + normalizada + " já foi adicionada."
    );
    var participantes = amigo.pessoas.map(function (pessoa) {
      return pessoa.nome;
    });
    var pares = analisarParesHistoricos(texto, participantes);
    amigo.historicoManual[normalizada] = { virada: normalizada, pares: pares };
    return amigo.historicoManual[normalizada];
  }

  function atualizarHistoricoManual(estado, viradaAntiga, viradaNova, texto, data) {
    var amigo = estado.amigoOculto;
    exigir(
      amigo.historicoManual[viradaAntiga],
      "A edição passada " + viradaAntiga + " não existe."
    );
    var normalizada = String(viradaNova || "").trim();
    exigir(
      !amigo.edicoes[normalizada],
      "A virada " + normalizada + " já está cadastrada no app."
    );
    validarViradaPassada(normalizada, data);
    if (normalizada !== viradaAntiga) {
      exigir(
        !amigo.historicoManual[normalizada],
        "A edição passada " + normalizada + " já foi adicionada."
      );
    }
    var participantes = amigo.pessoas.map(function (pessoa) {
      return pessoa.nome;
    });
    var pares = analisarParesHistoricos(texto, participantes);
    if (normalizada !== viradaAntiga) {
      delete amigo.historicoManual[viradaAntiga];
    }
    amigo.historicoManual[normalizada] = { virada: normalizada, pares: pares };
    return amigo.historicoManual[normalizada];
  }

  function removerHistoricoManual(estado, virada) {
    var amigo = estado.amigoOculto;
    if (!amigo.historicoManual[virada]) {
      return false;
    }
    delete amigo.historicoManual[virada];
    return true;
  }

  function mapasDeHistoricoUsado(historicoUsado) {
    return Object.keys(historicoUsado || {})
      .sort()
      .map(function (virada) {
        return { virada: virada, mapa: historicoUsado[virada] };
      });
  }

  async function derivarMapaDaEdicao(estado, edicao, chaveSorteador) {
    if (edicao.pares) {
      return edicao.pares;
    }
    exigir(edicao.sorteadoEm, "A edição " + edicao.virada + " ainda não foi sorteada.");
    var semente = edicao.semente;
    if (!semente && edicao.sementeTrancada) {
      // Uso interno, só para a regra de não repetir a última edição. A tela
      // nunca mostra a semente nem o resultado.
      var chave = chaveSorteador || carregarChaveSorteador();
      exigir(chave, "Falta a chave de proteção do sorteador neste navegador.");
      semente = await Criptografia.abrirComChave(edicao.sementeTrancada, chave);
    }
    return Sorteio.derivarMapa({
      semente: semente,
      participantes: edicao.participantes,
      regra: edicao.regra,
      circular: edicao.circular === true,
      mapasAnteriores: mapasDeHistoricoUsado(edicao.historicoUsado)
    });
  }

  async function mapasHistoricos(estado, virada, chaveSorteador) {
    var amigo = estado.amigoOculto;
    var limite = String(virada || Sorteio.viradaAtual());
    var mapas = [];
    var chavesEdicoes = Object.keys(amigo.edicoes).filter(function (chave) {
      return chave < limite && amigo.edicoes[chave].sorteadoEm;
    });
    var indice;
    for (indice = 0; indice < chavesEdicoes.length; indice += 1) {
      var chave = chavesEdicoes[indice];
      mapas.push({
        virada: chave,
        mapa: await derivarMapaDaEdicao(estado, amigo.edicoes[chave], chaveSorteador)
      });
    }
    Object.keys(amigo.historicoManual).forEach(function (chave) {
      if (chave < limite) {
        mapas.push({
          virada: chave,
          mapa: amigo.historicoManual[chave].pares
        });
      }
    });
    mapas.sort(function (a, b) {
      return a.virada.localeCompare(b.virada);
    });
    var vistas = new Set();
    mapas.forEach(function (item) {
      exigir(
        !vistas.has(item.virada),
        "A virada " + item.virada + " aparece duas vezes no histórico."
      );
      vistas.add(item.virada);
    });
    return mapas;
  }

  async function contagemDaEdicao(estado, edicao) {
    var mapas;
    if (edicao.sorteadoEm) {
      mapas = mapasDeHistoricoUsado(edicao.historicoUsado);
    } else {
      mapas = await mapasHistoricos(estado, edicao.virada);
    }
    return Sorteio.contarSorteios(
      edicao.participantes,
      Sorteio.paresProibidos(edicao.regra, mapas)
    );
  }

  function historicoUsadoParaRegra(regra, mapas) {
    var usados = Sorteio.selecionarMapas(regra, mapas);
    var resultado = {};
    usados.forEach(function (item) {
      resultado[item.virada] = item.mapa;
    });
    return resultado;
  }

  function registrarSorteioDaEdicao(edicao, dados) {
    exigir(!edicao.sorteadoEm, "Esta edição já foi sorteada.");
    edicao.semente = dados.sementeTrancada ? "" : dados.semente;
    edicao.sementeTrancada = dados.sementeTrancada || "";
    edicao.circular = true;
    edicao.payloads = Object.assign({}, dados.cargas);
    edicao.sorteadoEm = new Date().toISOString();
    edicao.historicoUsado = Object.assign({}, dados.historicoUsado);
    return edicao;
  }

  // Depois do sorteio, gera a mensagem de uma pessoa com a chave pública dela:
  // seja quem não tinha mandado a chave, seja quem perdeu a chave privada e
  // mandou outra. Reabre a semente (trancada com a chave de proteção), refaz o
  // mapa e tranca só a mensagem dessa pessoa. O sorteio não muda e as mensagens
  // das outras pessoas continuam valendo. O resultado não é mostrado nem
  // guardado.
  async function gerarMensagem(estado, edicao, nome, chave, chaveSorteador) {
    exigir(edicao.sorteadoEm, "A edição " + edicao.virada + " ainda não foi sorteada.");
    exigir(
      edicao.participantes.indexOf(nome) !== -1,
      nome + " não participa da edição " + edicao.virada + "."
    );
    var analise = exigirChavePublica(chave);
    var repetida = outraPessoaComChave(edicao.chaves, nome, analise.base32);
    exigir(
      !repetida,
      "Essa chave já está cadastrada para " +
        repetida +
        ". A mesma chave não pode ser usada por duas pessoas."
    );
    var semente = edicao.semente;
    if (!semente) {
      var protecao = chaveSorteador || carregarChaveSorteador();
      exigir(protecao, "Falta a chave de proteção do sorteador neste navegador.");
      semente = await Criptografia.abrirComChave(edicao.sementeTrancada, protecao);
    }
    var mapa = await Sorteio.derivarMapa({
      semente: semente,
      participantes: edicao.participantes,
      regra: edicao.regra,
      circular: edicao.circular === true,
      mapasAnteriores: mapasDeHistoricoUsado(edicao.historicoUsado)
    });
    var carga = await Transporte.cifrarMensagem({
      chave: analise.base32,
      mapa: mapa,
      nome: nome,
      semente: semente,
      virada: edicao.virada
    });
    edicao.chaves[nome] = analise.base32;
    edicao.payloads[nome] = carga;
    return carga;
  }

  function exportarBackup(estado) {
    return JSON.stringify(estado, null, 2);
  }

  // Arquivo único de backup: estado de todos os grupos (com as sementes
  // trancadas) e a chave de proteção do sorteador, para abrir fora do app.
  function exportarBackupCompleto(estado, chaveSorteador) {
    var chave = chaveSorteador
      ? Criptografia.analisarChaveSorteador(chaveSorteador)
      : null;
    return JSON.stringify(
      {
        tipo: TIPO_BACKUP,
        versao: 1,
        estado: estado,
        sorteador: chave ? { chave: chave } : null
      },
      null,
      2
    );
  }

  // Se o texto é um backup completo, devolve { textoEstado, chaveSorteador };
  // se for o formato antigo (só o estado), devolve null.
  function lerBackupCompleto(texto) {
    var dados;
    try {
      dados = JSON.parse(texto);
    } catch (erro) {
      return null;
    }
    if (!dados || typeof dados !== "object" || dados.tipo !== TIPO_BACKUP) {
      return null;
    }
    exigir(dados.estado && typeof dados.estado === "object", "O backup não tem dados.");
    var chave = null;
    if (dados.sorteador && dados.sorteador.chave) {
      chave = Criptografia.analisarChaveSorteador(dados.sorteador.chave);
      exigir(chave, "A chave de proteção do backup é inválida.");
    }
    return { textoEstado: JSON.stringify(dados.estado), chaveSorteador: chave };
  }

  // Devolve { estado, modo }. Arquivo com vários grupos (ou o estado de um
  // aparelho) substitui tudo; arquivo com um grupo só, do formato antigo, entra
  // como um grupo novo ao lado dos que já existem.
  function importarBackup(texto, data, atual) {
    var dados;
    try {
      dados = JSON.parse(texto);
    } catch (erro) {
      throw new ErroEstado("O arquivo não é um JSON válido.");
    }
    var importado;
    var modo = "substituir";
    if (dados && typeof dados === "object" && (dados.grupos || dados.amigoOculto)) {
      importado = validarEstado(dados);
    } else {
      var grupo = validarAmigoOculto(dados);
      if (atual) {
        grupo.nome = normalizarNomeDeGrupo(grupo.nome) || "GRUPO";
        var existentes = Object.keys(atual.grupos).map(function (id) {
          return atual.grupos[id].nome;
        });
        var base = grupo.nome;
        var contador = 2;
        while (existentes.indexOf(grupo.nome) !== -1) {
          grupo.nome = base + " " + contador;
          contador += 1;
        }
        var copia = {};
        Object.keys(atual.grupos).forEach(function (id) {
          copia[id] = clonar(atual.grupos[id]);
        });
        var idNovo = novoIdDeGrupo(copia);
        copia[idNovo] = grupo;
        importado = montarEstado(copia, idNovo);
        modo = "adicionar";
      } else {
        var unico = {};
        var idUnico = novoIdDeGrupo();
        unico[idUnico] = grupo;
        importado = montarEstado(unico, idUnico);
      }
    }
    garantirEdicoes(importado, data);
    return { estado: importado, modo: modo };
  }

  function listarGrupos(estado) {
    return Object.keys(estado.grupos)
      .map(function (id) {
        var grupo = estado.grupos[id];
        return {
          id: id,
          nome: grupo.nome,
          ativo: id === estado.ativo,
          pessoas: grupo.pessoas.length,
          sorteadas: Object.keys(grupo.edicoes).filter(function (virada) {
            return grupo.edicoes[virada].sorteadoEm;
          }).length
        };
      })
      .sort(function (a, b) {
        return a.nome.localeCompare(b.nome, "pt-BR");
      });
  }

  function nomeDeGrupoLivre(estado, nome, exceto) {
    var normalizado = normalizarNomeDeGrupo(nome);
    exigir(normalizado.length > 0, "Digite um nome para o grupo.");
    Object.keys(estado.grupos).forEach(function (id) {
      exigir(
        id === exceto || estado.grupos[id].nome !== normalizado,
        "Já existe um grupo com o nome " + normalizado + "."
      );
    });
    return normalizado;
  }

  function criarGrupo(estado, nome, data) {
    var normalizado = nomeDeGrupoLivre(estado, nome);
    var id = novoIdDeGrupo(estado.grupos);
    estado.grupos[id] = grupoVazio(normalizado);
    garantirEdicaoDoGrupo(estado.grupos[id], data);
    estado.ativo = id;
    return id;
  }

  function renomearGrupo(estado, id, nome) {
    exigir(estado.grupos[id], "O grupo não existe.");
    estado.grupos[id].nome = nomeDeGrupoLivre(estado, nome, id);
  }

  function selecionarGrupo(estado, id) {
    exigir(estado.grupos[id], "O grupo não existe.");
    estado.ativo = id;
  }

  // Pode apagar todos os grupos. O app sempre lê o grupo ativo, então, se o
  // último for apagado, volta o estado inicial: um grupo vazio, sem pessoas,
  // chaves nem edições. Devolve true quando isso acontece.
  function excluirGrupo(estado, id, data) {
    exigir(estado.grupos[id], "O grupo não existe.");
    delete estado.grupos[id];
    if (Object.keys(estado.grupos).length === 0) {
      var novoId = novoIdDeGrupo(estado.grupos);
      estado.grupos[novoId] = grupoVazio();
      garantirEdicaoDoGrupo(estado.grupos[novoId], data);
      estado.ativo = novoId;
      return true;
    }
    if (estado.ativo === id) {
      estado.ativo = listarGrupos(estado)[0].id;
    }
    return false;
  }

  return {
    CHAVE_ARMAZENAMENTO: CHAVE_ARMAZENAMENTO,
    CHAVE_PARTICIPANTE: CHAVE_PARTICIPANTE,
    VERSAO: VERSAO,
    AVISO_BACKUP: AVISO_BACKUP,
    ErroEstado: ErroEstado,
    estadoVazio: estadoVazio,
    urlAtual: urlAtual,
    clonar: clonar,
    carregar: carregar,
    salvar: salvar,
    armazenamentoFunciona: armazenamentoFunciona,
    limpar: limpar,
    TIPO_BACKUP: TIPO_BACKUP,
    carregarChaveSorteador: carregarChaveSorteador,
    salvarChaveSorteador: salvarChaveSorteador,
    garantirChaveSorteador: garantirChaveSorteador,
    exportarBackupCompleto: exportarBackupCompleto,
    lerBackupCompleto: lerBackupCompleto,
    carregarChaveParticular: carregarChaveParticular,
    salvarChaveParticular: salvarChaveParticular,
    limparChaveParticular: limparChaveParticular,
    adicionarPessoa: adicionarPessoa,
    removerPessoa: removerPessoa,
    atualizarChavePessoa: atualizarChavePessoa,
    garantirEdicaoAtual: garantirEdicaoAtual,
    listarGrupos: listarGrupos,
    criarGrupo: criarGrupo,
    renomearGrupo: renomearGrupo,
    selecionarGrupo: selecionarGrupo,
    excluirGrupo: excluirGrupo,
    normalizarNomeDeGrupo: normalizarNomeDeGrupo,
    obterEdicao: obterEdicao,
    listarEdicoes: listarEdicoes,
    atualizarRegraDaEdicao: atualizarRegraDaEdicao,
    statusChavesDoGrupo: statusChavesDoGrupo,
    statusChavesDaEdicao: statusChavesDaEdicao,
    podeSortear: podeSortear,
    gerarMensagem: gerarMensagem,
    analisarParesHistoricos: analisarParesHistoricos,
    formatarParesHistoricos: formatarParesHistoricos,
    adicionarHistoricoManual: adicionarHistoricoManual,
    atualizarHistoricoManual: atualizarHistoricoManual,
    removerHistoricoManual: removerHistoricoManual,
    mapasHistoricos: mapasHistoricos,
    derivarMapaDaEdicao: derivarMapaDaEdicao,
    contagemDaEdicao: contagemDaEdicao,
    historicoUsadoParaRegra: historicoUsadoParaRegra,
    registrarSorteioDaEdicao: registrarSorteioDaEdicao,
    exportarBackup: exportarBackup,
    importarBackup: importarBackup,
    validarEstado: validarEstado,
    validarAmigoOculto: validarAmigoOculto
  };
});
