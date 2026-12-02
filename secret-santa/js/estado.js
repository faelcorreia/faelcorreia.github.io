"use strict";

/*
 * Esta parte guarda as coisas no próprio aparelho.
 *
 * O grupo tem uma lista de pessoas e uma lista de anos. A lista de pessoas é
 * reaproveitada nos próximos anos: quem já mandou a chave pública não precisa
 * mandar de novo. Cada ano guarda uma fotografia das pessoas e das chaves
 * daquele ano, para que mudanças futuras não estraguem o passado.
 *
 * O mapa de quem tirou quem NUNCA é guardado. Ficam só a semente, as pessoas,
 * as chaves públicas e as mensagens trancadas. A chave privada de quem participa
 * fica separada, porque ela é pessoal e não faz parte do backup do grupo.
 */

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica(
      require("./criptografia.js"),
      require("./sorteio.js")
    );
  } else {
    raiz.Estado = fabrica(raiz.Criptografia, raiz.Sorteio);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (
  Criptografia,
  Sorteio
) {
  var CHAVE_ARMAZENAMENTO = "relevador-amigo-oculto";
  var CHAVE_PARTICIPANTE = "relevador-amigo-oculto-chave";
  var VERSAO = 1;

  function ErroEstado(mensagem) {
    var erro = new Error(mensagem);
    erro.name = "ErroEstado";
    erro.codigo = "estado-invalido";
    return erro;
  }

  function estadoVazio() {
    return {
      versao: VERSAO,
      amigoOculto: {
        nome: "Meu grupo",
        pessoas: [],
        anos: {}
      }
    };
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

  function clonar(valor) {
    return JSON.parse(JSON.stringify(valor));
  }

  function exigir(condicao, mensagem) {
    if (!condicao) {
      throw new ErroEstado(mensagem);
    }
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

  function validarAno(chaveAno, registro) {
    var ano = Number(chaveAno);
    exigir(Number.isInteger(ano) && ano > 0, "O backup tem um ano inválido.");
    exigir(registro && typeof registro === "object", "O backup tem um ano vazio.");

    exigir(
      Array.isArray(registro.participantes),
      "O ano " + ano + " não tem lista de participantes."
    );
    var nomes = [];
    var vistos = new Set();
    registro.participantes.forEach(function (valor) {
      var nome = Sorteio.normalizarNome(valor);
      exigir(nome.length > 0, "O ano " + ano + " tem um participante sem nome.");
      exigir(
        !vistos.has(nome),
        "O ano " + ano + " tem o nome " + nome + " repetido."
      );
      vistos.add(nome);
      nomes.push(nome);
    });

    exigir(
      registro.chaves && typeof registro.chaves === "object",
      "O ano " + ano + " não tem as chaves públicas."
    );
    var chaves = {};
    var chavesVistas = new Map();
    Object.keys(registro.chaves).forEach(function (nomeBruto) {
      var nome = Sorteio.normalizarNome(nomeBruto);
      exigir(
        vistos.has(nome),
        "O ano " + ano + " tem chave para uma pessoa que não participa: " + nome
      );
      var chave = normalizarChave(registro.chaves[nomeBruto], nome, "pública");
      if (chave) {
        exigir(
          !chavesVistas.has(chave),
          "A mesma chave pública aparece para " +
            chavesVistas.get(chave) +
            " e " +
            nome +
            " no ano " +
            ano +
            "."
        );
        chavesVistas.set(chave, nome);
      }
      chaves[nome] = chave;
    });

    var regra = registro.regra || "ano-anterior";
    exigir(
      Sorteio.REGRAS.indexOf(regra) !== -1,
      "O ano " + ano + " tem uma regra inválida."
    );

    var semente = registro.semente || "";
    var sorteadoEm = registro.sorteadoEm || "";
    var payloads = registro.payloads || {};
    exigir(
      typeof semente === "string" && typeof sorteadoEm === "string",
      "O ano " + ano + " tem dados de sorteio inválidos."
    );
    exigir(
      payloads && typeof payloads === "object",
      "O ano " + ano + " tem uma lista de mensagens inválida."
    );

    var desenhado = semente.length > 0 || sorteadoEm.length > 0;
    var mensagens = {};
    Object.keys(payloads).forEach(function (nomeBruto) {
      var nome = Sorteio.normalizarNome(nomeBruto);
      exigir(
        vistos.has(nome),
        "O ano " + ano + " tem mensagem para uma pessoa que não participa: " + nome
      );
      var carga = payloads[nomeBruto];
      exigir(
        typeof carga === "string",
        "A mensagem de " + nome + " no ano " + ano + " não é um texto."
      );
      try {
        exigir(
          Criptografia.decodificarBase32(carga).length >= 60,
          "A mensagem de " + nome + " no ano " + ano + " está incompleta."
        );
      } catch (erro) {
        throw new ErroEstado(
          "A mensagem de " + nome + " no ano " + ano + " está inválida."
        );
      }
      mensagens[nome] = carga;
    });

    if (!desenhado) {
      exigir(
        Object.keys(mensagens).length === 0,
        "O ano " + ano + " tem mensagens sem ter sido sorteado."
      );
      payloads = {};
    } else {
      exigir(
        semente.length === 64,
        "A semente do ano " + ano + " não tem 64 caracteres hex."
      );
      try {
        var octetosSemente = Criptografia.hexParaOctetos(semente);
        exigir(octetosSemente.length === 32, "A semente do ano " + ano + " é inválida.");
      } catch (erro) {
        throw new ErroEstado("A semente do ano " + ano + " é inválida.");
      }
      exigir(
        sorteadoEm.length > 0,
        "O ano " + ano + " não tem a data do sorteio."
      );
      nomes.forEach(function (nome) {
        exigir(
          chaves[nome] && chaves[nome].length > 0,
          "Falta a chave pública de " + nome + " no ano " + ano + "."
        );
        exigir(
          typeof mensagens[nome] === "string",
          "Falta a mensagem de " + nome + " no ano " + ano + "."
        );
      });
      payloads = mensagens;
    }

    return {
      participantes: nomes,
      chaves: chaves,
      regra: regra,
      semente: semente,
      payloads: payloads,
      sorteadoEm: sorteadoEm
    };
  }

  function validarAmigoOculto(dados) {
    exigir(dados && typeof dados === "object", "O backup não tem um grupo.");
    exigir(typeof dados.nome === "string", "O grupo não tem nome.");
    exigir(dados.anos && typeof dados.anos === "object", "O backup não tem anos.");
    var pessoas = validarPessoas(dados.pessoas || []);
    var anos = {};
    Object.keys(dados.anos).forEach(function (chaveAno) {
      var chave = String(Number(chaveAno));
      exigir(!anos[chave], "O backup tem o ano " + chave + " repetido.");
      anos[chave] = validarAno(chaveAno, dados.anos[chaveAno]);
    });
    return {
      nome: dados.nome,
      pessoas: pessoas,
      anos: anos
    };
  }

  function validarEstado(dados) {
    exigir(dados && typeof dados === "object", "O arquivo não tem dados.");
    exigir(dados.versao === VERSAO, "A versão do arquivo não é compatível.");
    return {
      versao: VERSAO,
      amigoOculto: validarAmigoOculto(dados.amigoOculto)
    };
  }

  function carregar(armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return estadoVazio();
    }
    try {
      var bruto = arm.getItem(CHAVE_ARMAZENAMENTO);
      if (!bruto) {
        return estadoVazio();
      }
      return validarEstado(JSON.parse(bruto));
    } catch (erro) {
      return estadoVazio();
    }
  }

  function salvar(estado, armazenamento) {
    var arm = armazenamento || armazenamentoPadrao();
    if (!arm) {
      return false;
    }
    try {
      arm.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(estado));
      return true;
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

  function adicionarPessoa(amigo, nome) {
    var normalizado = Sorteio.normalizarNome(nome);
    exigir(normalizado.length > 0, "Digite um nome.");
    exigir(
      !amigo.pessoas.some(function (pessoa) {
        return pessoa.nome === normalizado;
      }),
      "A pessoa " + normalizado + " já está no grupo."
    );
    var pessoa = { nome: normalizado, chavePublica: "" };
    amigo.pessoas.push(pessoa);
    return pessoa;
  }

  function removerPessoa(amigo, nome) {
    var antes = amigo.pessoas.length;
    amigo.pessoas = amigo.pessoas.filter(function (pessoa) {
      return pessoa.nome !== nome;
    });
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

  function atualizarChavePessoa(amigo, nome, chave) {
    var pessoa = amigo.pessoas.find(function (item) {
      return item.nome === nome;
    });
    exigir(pessoa, "A pessoa " + nome + " não está no grupo.");
    if (String(chave || "").trim() === "") {
      pessoa.chavePublica = "";
      return "";
    }
    var analise = Criptografia.analisarChavePublica(chave);
    exigir(
      analise,
      "Chave pública inválida. Confira se copiou os 52 caracteres."
    );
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
    return analise.base32;
  }

  function proximoAno(estado) {
    var anos = Object.keys(estado.amigoOculto.anos).map(Number);
    if (anos.length === 0) {
      return new Date().getFullYear() + 1;
    }
    return Math.max.apply(null, anos) + 1;
  }

  function adicionarAno(estado, ano) {
    var numero = Number(ano);
    exigir(Number.isInteger(numero) && numero > 0, "O ano precisa ser um número.");
    var amigo = estado.amigoOculto;
    exigir(!amigo.anos[String(numero)], "O ano " + numero + " já está cadastrado.");
    var chaves = {};
    var participantes = [];
    amigo.pessoas.forEach(function (pessoa) {
      participantes.push(pessoa.nome);
      if (pessoa.chavePublica) {
        chaves[pessoa.nome] = pessoa.chavePublica;
      }
    });
    var registro = {
      participantes: participantes,
      chaves: chaves,
      regra: "ano-anterior",
      semente: "",
      payloads: {},
      sorteadoEm: ""
    };
    amigo.anos[String(numero)] = registro;
    return registro;
  }

  function obterAno(estado, ano) {
    return estado.amigoOculto.anos[String(Number(ano))] || null;
  }

  function atualizarParticipantesDoAno(registro, nomes) {
    exigir(!registro.sorteadoEm, "Ano sorteado não pode mudar os participantes.");
    var vistos = new Set();
    var limpos = [];
    (nomes || []).forEach(function (valor) {
      var nome = Sorteio.normalizarNome(valor);
      if (!nome) {
        return;
      }
      exigir(!vistos.has(nome), "O nome " + nome + " está repetido.");
      vistos.add(nome);
      limpos.push(nome);
    });
    registro.participantes = limpos;
    Object.keys(registro.chaves).forEach(function (nome) {
      if (!vistos.has(nome)) {
        delete registro.chaves[nome];
      }
    });
    registro.payloads = {};
    registro.semente = "";
    registro.sorteadoEm = "";
    return registro;
  }

  function atualizarChaveDoAno(registro, nome, chave) {
    exigir(!registro.sorteadoEm, "Ano sorteado não pode mudar as chaves.");
    exigir(
      registro.participantes.indexOf(nome) !== -1,
      "A pessoa " + nome + " não participa deste ano."
    );
    if (String(chave || "").trim() === "") {
      delete registro.chaves[nome];
      return "";
    }
    var analise = Criptografia.analisarChavePublica(chave);
    exigir(
      analise,
      "Chave pública inválida. Confira se copiou os 52 caracteres."
    );
    var repetida = outraPessoaComChave(
      registro.chaves,
      nome,
      analise.base32
    );
    exigir(
      !repetida,
      "Essa chave já está cadastrada para " +
        repetida +
        ". A mesma chave não pode ser usada por duas pessoas."
    );
    registro.chaves[nome] = analise.base32;
    return analise.base32;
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

  function statusChavesDoAno(registro) {
    return statusDeChaves(registro.participantes, registro.chaves);
  }

  function podeSortear(registro) {
    if (registro.participantes.length < 2) {
      return {
        ok: false,
        faltando: [],
        invalidas: [],
        motivo: "É preciso pelo menos 2 participantes para sortear."
      };
    }
    var faltando = [];
    var invalidas = [];
    var vistas = new Map();
    registro.participantes.forEach(function (nome) {
      var valor = registro.chaves[nome] || "";
      if (!valor) {
        faltando.push(nome);
        return;
      }
      var analise = Criptografia.analisarChavePublica(valor);
      if (!analise) {
        invalidas.push(nome);
        return;
      }
      if (vistas.has(analise.base32)) {
        invalidas.push(nome + " (mesma chave de " + vistas.get(analise.base32) + ")");
        return;
      }
      vistas.set(analise.base32, nome);
    });
    if (faltando.length > 0) {
      return {
        ok: false,
        faltando: faltando,
        invalidas: invalidas,
        motivo: "Falta a chave pública de: " + faltando.join(", ") + "."
      };
    }
    if (invalidas.length > 0) {
      return {
        ok: false,
        faltando: faltando,
        invalidas: invalidas,
        motivo: "Confira as chaves de: " + invalidas.join(", ") + "."
      };
    }
    return { ok: true, faltando: [], invalidas: [], motivo: "" };
  }

  function registrarSorteioDoAno(registro, resultado) {
    exigir(!registro.sorteadoEm, "Este ano já foi sorteado.");
    registro.semente = resultado.semente;
    registro.payloads = Object.assign({}, resultado.cargas);
    registro.sorteadoEm = new Date().toISOString();
    return registro;
  }

  async function mapasAnteriores(estado, anoAtual) {
    var limite = Number(anoAtual);
    var anos = Object.keys(estado.amigoOculto.anos)
      .map(Number)
      .filter(function (ano) {
        return (
          ano < limite &&
          estado.amigoOculto.anos[String(ano)].sorteadoEm
        );
      })
      .sort(function (a, b) {
        return a - b;
      });
    var mapas = [];
    var indice;
    for (indice = 0; indice < anos.length; indice += 1) {
      var ano = anos[indice];
      var registro = estado.amigoOculto.anos[String(ano)];
      mapas.push({
        ano: ano,
        mapa: await Sorteio.derivarMapa({
          semente: registro.semente,
          participantes: registro.participantes,
          regra: registro.regra,
          mapasAnteriores: mapas
        })
      });
    }
    return mapas;
  }

  async function derivarMapaDoAno(estado, ano) {
    var registro = obterAno(estado, ano);
    exigir(registro, "O ano " + ano + " não está cadastrado.");
    exigir(registro.sorteadoEm, "O ano " + ano + " ainda não foi sorteado.");
    return Sorteio.derivarMapa({
      semente: registro.semente,
      participantes: registro.participantes,
      regra: registro.regra,
      mapasAnteriores: await mapasAnteriores(estado, ano)
    });
  }

  function exportarBackup(estado) {
    return JSON.stringify(estado.amigoOculto, null, 2);
  }

  function importarBackup(texto) {
    var dados;
    try {
      dados = JSON.parse(texto);
    } catch (erro) {
      throw new ErroEstado("O arquivo não é um JSON válido.");
    }
    if (dados && typeof dados === "object" && dados.amigoOculto) {
      return validarEstado(dados);
    }
    return {
      versao: VERSAO,
      amigoOculto: validarAmigoOculto(dados)
    };
  }

  return {
    CHAVE_ARMAZENAMENTO: CHAVE_ARMAZENAMENTO,
    CHAVE_PARTICIPANTE: CHAVE_PARTICIPANTE,
    VERSAO: VERSAO,
    ErroEstado: ErroEstado,
    estadoVazio: estadoVazio,
    urlAtual: urlAtual,
    clonar: clonar,
    carregar: carregar,
    salvar: salvar,
    limpar: limpar,
    carregarChaveParticular: carregarChaveParticular,
    salvarChaveParticular: salvarChaveParticular,
    limparChaveParticular: limparChaveParticular,
    adicionarPessoa: adicionarPessoa,
    removerPessoa: removerPessoa,
    atualizarChavePessoa: atualizarChavePessoa,
    proximoAno: proximoAno,
    adicionarAno: adicionarAno,
    obterAno: obterAno,
    atualizarParticipantesDoAno: atualizarParticipantesDoAno,
    atualizarChaveDoAno: atualizarChaveDoAno,
    statusChavesDoGrupo: statusChavesDoGrupo,
    statusChavesDoAno: statusChavesDoAno,
    podeSortear: podeSortear,
    registrarSorteioDoAno: registrarSorteioDoAno,
    mapasAnteriores: mapasAnteriores,
    derivarMapaDoAno: derivarMapaDoAno,
    exportarBackup: exportarBackup,
    importarBackup: importarBackup,
    validarEstado: validarEstado,
    validarAmigoOculto: validarAmigoOculto
  };
});
