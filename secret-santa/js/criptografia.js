"use strict";

/*
 * Esta parte faz as contas de criptografia. Ela não mexe na tela.
 *
 * A ideia é simples: cada pessoa tem duas chaves. A chave PÚBLICA é como um
 * cadeado que qualquer um pode usar para trancar uma mensagem. A chave
 * PRIVADA é a única que abre o cadeado. Quem organiza o sorteio recebe só os
 * cadeados (as chaves públicas), então consegue trancar as mensagens mas não
 * consegue abrir nenhuma delas.
 *
 * O texto trancado é chamado de carga (payload): são os pedaços da chave
 * temporária, do número usado uma vez só e da mensagem já embaralhada. Ele é
 * escrito em base32, um alfabeto de letras maiúsculas e números que pode ir
 * num link sem quebrar.
 */

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica();
  } else {
    raiz.Criptografia = fabrica();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  var INFO = new TextEncoder().encode("gerenciador-amigo-oculto-v2");
  // Info própria da chave de proteção do sorteador: nunca se confunde com a das mensagens.
  var INFO_SORTEADOR = new TextEncoder().encode("gerenciador-amigo-oculto-sorteador-v1");
  // Todo texto cifrado tem exatamente este tamanho (preenchido com zeros), para
  // que o tamanho da carga não revele o tamanho do nome sorteado. Texto maior
  // que isso é recusado, nunca vira um segundo bloco.
  var TAMANHO_TEXTO = 96;
  var PONTO_BASE = new Uint8Array(32);
  PONTO_BASE[0] = 9;

  // Cabeçalho fixo que o navegador espera para ler uma chave privada X25519
  // no formato PKCS#8. Depois dele vêm os 32 pedaços secretos da chave.
  var CABECALHO_PKCS8 = new Uint8Array([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e,
    0x04, 0x22, 0x04, 0x20
  ]);

  function erroComCodigo(codigo, mensagem) {
    var erro = new Error(mensagem || codigo);
    erro.codigo = codigo;
    return erro;
  }

  function erroMalformado() {
    return erroComCodigo("malformado", "O código está incompleto.");
  }

  function erroSemSuporte() {
    return erroComCodigo(
      "sem-suporte",
      "Este navegador não tem a criptografia necessária. Atualize o navegador."
    );
  }

  // Erro de "o navegador não sabe fazer isso" é diferente de "chave errada":
  // sem essa distinção a pessoa acharia que perdeu a chave.
  function ehSemSuporte(erro) {
    return (
      !globalThis.crypto ||
      !globalThis.crypto.subtle ||
      (erro && erro.name === "NotSupportedError")
    );
  }

  // Testa de verdade se o navegador gera chaves X25519. Devolve true ou false.
  async function suportaX25519() {
    try {
      if (
        globalThis.isSecureContext === false ||
        !globalThis.crypto ||
        !globalThis.crypto.subtle
      ) {
        return false;
      }
      await globalThis.crypto.subtle.generateKey({ name: "X25519" }, true, [
        "deriveBits"
      ]);
      return true;
    } catch (erro) {
      return false;
    }
  }

  function erroChaveErrada() {
    return erroComCodigo("chave-errada", "A chave privada não abre esta mensagem.");
  }

  // Tira espaços, quebras de linha e o sinal "=" que às vezes vem colado.
  // Também aceita letras minúsculas, porque ninguém deve precisar entender
  // de maiúsculas para usar o programa.
  function normalizarBase32(valor) {
    return String(valor === null || valor === undefined ? "" : valor)
      .replace(/[\s\u200b-\u200d\u2060\ufeff]+/g, "")
      .replace(/=+$/g, "")
      .toUpperCase();
  }

  // Transforma os pedaços da chave em letras e números. É assim que ela vira uma linha
  // que pode ser copiada no WhatsApp sem virar um monte de símbolos estranhos.
  function codificarBase32(octetos) {
    var saida = "";
    var acumulado = 0;
    var bits = 0;
    var indice;
    for (indice = 0; indice < octetos.length; indice += 1) {
      acumulado = (acumulado << 8) | octetos[indice];
      bits += 8;
      while (bits >= 5) {
        saida += ALFABETO[(acumulado >>> (bits - 5)) & 31];
        bits -= 5;
      }
      acumulado &= (1 << bits) - 1;
    }
    if (bits > 0) {
      saida += ALFABETO[(acumulado << (5 - bits)) & 31];
    }
    return saida;
  }

  function decodificarBase32(valor) {
    var limpo = normalizarBase32(valor);
    if (!limpo || !/^[A-Z2-7]+$/.test(limpo)) {
      throw erroMalformado();
    }
    var resto = limpo.length % 8;
    if (resto === 1 || resto === 3 || resto === 6) {
      throw erroMalformado();
    }
    var saida = [];
    var acumulado = 0;
    var bits = 0;
    var indice;
    var posicao;
    for (indice = 0; indice < limpo.length; indice += 1) {
      posicao = ALFABETO.indexOf(limpo.charAt(indice));
      acumulado = (acumulado << 5) | posicao;
      bits += 5;
      if (bits >= 8) {
        saida.push((acumulado >>> (bits - 8)) & 255);
        bits -= 8;
      }
      acumulado &= (1 << bits) - 1;
    }
    if (bits > 0 && acumulado !== 0) {
      throw erroMalformado();
    }
    return new Uint8Array(saida);
  }

  function concatenar(partes) {
    var tamanho = 0;
    var indice;
    for (indice = 0; indice < partes.length; indice += 1) {
      tamanho += partes[indice].length;
    }
    var saida = new Uint8Array(tamanho);
    var posicao = 0;
    for (indice = 0; indice < partes.length; indice += 1) {
      saida.set(partes[indice], posicao);
      posicao += partes[indice].length;
    }
    return saida;
  }

  function octetosParaHex(octetos) {
    var saida = "";
    var indice;
    for (indice = 0; indice < octetos.length; indice += 1) {
      saida += octetos[indice].toString(16).padStart(2, "0");
    }
    return saida;
  }

  function hexParaOctetos(texto) {
    var limpo = String(texto === null || texto === undefined ? "" : texto)
      .replace(/\s+/g, "")
      .toLowerCase();
    if (!/^[0-9a-f]+$/.test(limpo) || limpo.length % 2 !== 0) {
      throw erroComCodigo("semente-invalida", "A semente do sorteio está inválida.");
    }
    var saida = new Uint8Array(limpo.length / 2);
    var indice;
    for (indice = 0; indice < saida.length; indice += 1) {
      saida[indice] = parseInt(limpo.slice(indice * 2, indice * 2 + 2), 16);
    }
    return saida;
  }

  async function resumoSha256(dados) {
    return new Uint8Array(
      await globalThis.crypto.subtle.digest("SHA-256", dados)
    );
  }

  async function hmacSha256(chave, mensagem) {
    var chaveImportada = await globalThis.crypto.subtle.importKey(
      "raw",
      chave,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    var dados =
      typeof mensagem === "string"
        ? new TextEncoder().encode(mensagem)
        : mensagem;
    return new Uint8Array(
      await globalThis.crypto.subtle.sign("HMAC", chaveImportada, dados)
    );
  }

  // A impressão digital é um apelido curto para a chave pública. Ela serve
  // para duas pessoas conferirem, por telefone, se estão falando da mesma
  // chave, sem precisar ler a chave inteira.
  async function impressaoDigital(publicaBruta) {
    var resumo = await resumoSha256(publicaBruta);
    return codificarBase32(resumo).slice(0, 8);
  }

  // Cria um número secreto novo para um sorteio. Ele é guardado em hex porque
  // é curto e fácil de copiar num backup.
  function sementeAleatoria() {
    var octetos = new Uint8Array(32);
    globalThis.crypto.getRandomValues(octetos);
    return octetosParaHex(octetos);
  }

  function empacotarPrivadaPkcs8(escalar) {
    if (escalar.length !== 32) {
      throw erroChaveErrada();
    }
    return concatenar([CABECALHO_PKCS8, escalar]);
  }

  async function importarPrivada(privada) {
    var der;
    try {
      der =
        typeof privada === "string"
          ? decodificarBase32(privada)
          : new Uint8Array(privada);
    } catch (erro) {
      throw erroChaveErrada();
    }
    try {
      return await globalThis.crypto.subtle.importKey(
        "pkcs8",
        der,
        { name: "X25519" },
        false,
        ["deriveBits"]
      );
    } catch (erro) {
      throw ehSemSuporte(erro) ? erroSemSuporte() : erroChaveErrada();
    }
  }

  // Descobre a chave pública que combina com uma chave privada. O navegador
  // não entrega isso pronta, então usamos o número 9, que é o ponto de partida
  // público do X25519. O resultado é a chave pública.
  async function chavePublicaDaPrivada(privada) {
    var ponto = await globalThis.crypto.subtle.importKey(
      "raw",
      PONTO_BASE,
      { name: "X25519" },
      false,
      []
    );
    return new Uint8Array(
      await globalThis.crypto.subtle.deriveBits(
        { name: "X25519", public: ponto },
        privada,
        256
      )
    );
  }

  async function gerarPar() {
    var par = await globalThis.crypto.subtle.generateKey(
      { name: "X25519" },
      true,
      ["deriveBits"]
    );
    var publicaBruta = new Uint8Array(
      await globalThis.crypto.subtle.exportKey("raw", par.publicKey)
    );
    var exportada = new Uint8Array(
      await globalThis.crypto.subtle.exportKey("pkcs8", par.privateKey)
    );
    // Cada navegador pode exportar o PKCS#8 com um tamanho diferente. O
    // escalar secreto são sempre os últimos 32 bytes; refazemos o formato
    // fixo de 48 bytes e conferimos que a chave pública bate antes de mostrar.
    if (exportada.length < 32) {
      throw erroComCodigo("exportacao", "O navegador exportou a chave de forma inesperada.");
    }
    var privadaDer = empacotarPrivadaPkcs8(exportada.slice(exportada.length - 32));
    var conferida = await chavePublicaDaPrivada(await importarPrivada(privadaDer));
    if (codificarBase32(conferida) !== codificarBase32(publicaBruta)) {
      throw erroComCodigo("exportacao", "A chave gerada não passou na conferência.");
    }
    var publica = codificarBase32(publicaBruta);
    var privada = codificarBase32(privadaDer);
    return {
      publica: publica,
      privada: privada,
      publicaBruta: publicaBruta,
      privadaDer: privadaDer,
      impressao: await impressaoDigital(publicaBruta)
    };
  }

  async function derivarChaveAes(segredo, publicaEfemera, publicaDestino, usos) {
    var chaveHkdf = await globalThis.crypto.subtle.importKey(
      "raw",
      segredo,
      "HKDF",
      false,
      ["deriveKey"]
    );
    return globalThis.crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: concatenar([publicaEfemera, publicaDestino]),
        info: INFO
      },
      chaveHkdf,
      { name: "AES-GCM", length: 256 },
      false,
      usos
    );
  }

  // Preenche o texto com zeros até TAMANHO_TEXTO bytes. O primeiro byte guarda
  // o tamanho real do texto.
  function preencherTexto(texto) {
    var bytes = new TextEncoder().encode(texto);
    if (bytes.length > TAMANHO_TEXTO - 1) {
      throw erroComCodigo("texto-grande", "O texto é grande demais para a mensagem.");
    }
    var saida = new Uint8Array(TAMANHO_TEXTO);
    saida[0] = bytes.length;
    saida.set(bytes, 1);
    return saida;
  }

  function removerPreenchimento(octetos) {
    if (octetos.length !== TAMANHO_TEXTO || octetos[0] > TAMANHO_TEXTO - 1) {
      throw erroChaveErrada();
    }
    return octetos.slice(1, 1 + octetos[0]);
  }

  // Tranca um texto para uma pessoa. A chave temporária é derivada da semente
  // do sorteio, então o mesmo sorteio sempre gera a mesma carga. Isso permite
  // conferir tudo depois, sem guardar o mapa do sorteio em lugar nenhum.
  async function criptografarPara(opcoes) {
    var chavePublica = opcoes.chavePublica;
    var texto = opcoes.texto;
    var semente = opcoes.semente;
    var nome = opcoes.nome;

    var octetosSemente = hexParaOctetos(semente);
    if (octetosSemente.length !== 32) {
      throw erroComCodigo("semente-invalida", "A semente do sorteio está inválida.");
    }
    var publicaDestino = decodificarBase32(chavePublica);
    if (publicaDestino.length !== 32) {
      throw erroComCodigo(
        "chave-publica",
        "A chave pública não tem o tamanho certo."
      );
    }

    var escalar = (await hmacSha256(octetosSemente, "eph:" + nome)).slice(0, 32);
    var numeroUsadoUmaVez = (
      await hmacSha256(octetosSemente, "nonce:" + nome)
    ).slice(0, 12);

    var efemera = await importarPrivada(empacotarPrivadaPkcs8(escalar));
    var publicaEfemera = await chavePublicaDaPrivada(efemera);
    var chaveDestino = await globalThis.crypto.subtle.importKey(
      "raw",
      publicaDestino,
      { name: "X25519" },
      false,
      []
    );
    var segredo = new Uint8Array(
      await globalThis.crypto.subtle.deriveBits(
        { name: "X25519", public: chaveDestino },
        efemera,
        256
      )
    );
    var chaveAes = await derivarChaveAes(
      segredo,
      publicaEfemera,
      publicaDestino,
      ["encrypt"]
    );
    var cifrado = new Uint8Array(
      await globalThis.crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv: numeroUsadoUmaVez,
          tagLength: 128
        },
        chaveAes,
        preencherTexto(texto)
      )
    );
    return codificarBase32(
      concatenar([publicaEfemera, numeroUsadoUmaVez, cifrado])
    );
  }

  // Abre uma carga com a chave privada da pessoa. Se a chave estiver errada,
  // a conta não fecha e o navegador recusa a mensagem.
  async function decifrar(carga, privadaTexto) {
    var octetos;
    try {
      octetos = decodificarBase32(carga);
    } catch (erro) {
      throw erroMalformado();
    }
    if (octetos.length < 60) {
      throw erroMalformado();
    }
    var publicaEfemera = octetos.slice(0, 32);
    var numeroUsadoUmaVez = octetos.slice(32, 44);
    var cifrado = octetos.slice(44);
    if (cifrado.length < 16) {
      throw erroMalformado();
    }

    var privada = await importarPrivada(privadaTexto);
    var publicaDestino = await chavePublicaDaPrivada(privada);
    var chaveAes;
    try {
      chaveAes = await derivarChaveAes(
        await globalThis.crypto.subtle
          .deriveBits(
            {
              name: "X25519",
              public: await globalThis.crypto.subtle.importKey(
                "raw",
                publicaEfemera,
                { name: "X25519" },
                false,
                []
              )
            },
            privada,
            256
          )
          .then(function (resultado) {
            return new Uint8Array(resultado);
          }),
        publicaEfemera,
        publicaDestino,
        ["decrypt"]
      );
    } catch (erro) {
      throw ehSemSuporte(erro) ? erroSemSuporte() : erroChaveErrada();
    }

    try {
      var aberto = await globalThis.crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: numeroUsadoUmaVez,
          tagLength: 128
        },
        chaveAes,
        cifrado
      );
      return new TextDecoder("utf-8", { fatal: true }).decode(
        removerPreenchimento(new Uint8Array(aberto))
      );
    } catch (erro) {
      throw erroChaveErrada();
    }
  }

  // ---- Chave de proteção do sorteador (não toca nas mensagens das pessoas) ----
  // É uma chave simétrica de 32 bytes, guardada no navegador do sorteador. Ela
  // tranca a semente do sorteio, para que ninguém (nem o próprio sorteador)
  // veja o resultado sem querer ao olhar o armazenamento do navegador.

  function gerarChaveSorteador() {
    var octetos = new Uint8Array(32);
    globalThis.crypto.getRandomValues(octetos);
    return codificarBase32(octetos);
  }

  function analisarChaveSorteador(valor) {
    try {
      var bruta = decodificarBase32(valor);
      return bruta.length === 32 ? codificarBase32(bruta) : null;
    } catch (erro) {
      return null;
    }
  }

  async function impressaoChaveSorteador(chave) {
    var limpa = analisarChaveSorteador(chave);
    if (!limpa) {
      throw erroComCodigo("chave-sorteador", "A chave de proteção está inválida.");
    }
    var resumo = await resumoSha256(
      concatenar([INFO_SORTEADOR, decodificarBase32(limpa)])
    );
    return codificarBase32(resumo).slice(0, 8);
  }

  async function chaveAesSorteador(chave, usos) {
    var limpa = analisarChaveSorteador(chave);
    if (!limpa) {
      throw erroComCodigo("chave-sorteador", "A chave de proteção está inválida.");
    }
    var base = await globalThis.crypto.subtle.importKey(
      "raw",
      decodificarBase32(limpa),
      "HKDF",
      false,
      ["deriveKey"]
    );
    return globalThis.crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: INFO_SORTEADOR },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      usos
    );
  }

  async function trancarComChave(texto, chave) {
    var iv = new Uint8Array(12);
    globalThis.crypto.getRandomValues(iv);
    var cifrado = new Uint8Array(
      await globalThis.crypto.subtle.encrypt(
        { name: "AES-GCM", iv: iv, tagLength: 128 },
        await chaveAesSorteador(chave, ["encrypt"]),
        new TextEncoder().encode(texto)
      )
    );
    return codificarBase32(concatenar([iv, cifrado]));
  }

  async function abrirComChave(carga, chave) {
    var octetos;
    try {
      octetos = decodificarBase32(carga);
    } catch (erro) {
      throw erroMalformado();
    }
    if (octetos.length < 28) {
      throw erroMalformado();
    }
    try {
      var aberto = await globalThis.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: octetos.slice(0, 12), tagLength: 128 },
        await chaveAesSorteador(chave, ["decrypt"]),
        octetos.slice(12)
      );
      return new TextDecoder("utf-8", { fatal: true }).decode(aberto);
    } catch (erro) {
      throw erroComCodigo(
        "chave-sorteador",
        "A chave de proteção do sorteador não abre esta edição."
      );
    }
  }

  // Confere se uma linha é uma chave pública válida e devolve a forma limpa.
  function analisarChavePublica(valor) {
    try {
      var bruta = decodificarBase32(valor);
      if (bruta.length !== 32) {
        return null;
      }
      return { bruta: bruta, base32: codificarBase32(bruta) };
    } catch (erro) {
      return null;
    }
  }

  // Confere se uma linha é uma chave privada no formato certo.
  function analisarChavePrivada(valor) {
    try {
      var der = decodificarBase32(valor);
      if (der.length !== 48) {
        return null;
      }
      return { der: der, base32: codificarBase32(der) };
    } catch (erro) {
      return null;
    }
  }

  // Diz o que uma linha colada é: "publica", "privada" ou "invalida". Serve
  // para avisar quem colou a chave no campo errado, o erro mais comum.
  function classificarChave(valor) {
    if (analisarChavePublica(valor)) {
      return "publica";
    }
    if (analisarChavePrivada(valor)) {
      return "privada";
    }
    return "invalida";
  }

  return {
    normalizarBase32: normalizarBase32,
    codificarBase32: codificarBase32,
    decodificarBase32: decodificarBase32,
    octetosParaHex: octetosParaHex,
    hexParaOctetos: hexParaOctetos,
    resumoSha256: resumoSha256,
    hmacSha256: hmacSha256,
    impressaoDigital: impressaoDigital,
    sementeAleatoria: sementeAleatoria,
    empacotarPrivadaPkcs8: empacotarPrivadaPkcs8,
    importarPrivada: importarPrivada,
    chavePublicaDaPrivada: chavePublicaDaPrivada,
    gerarPar: gerarPar,
    suportaX25519: suportaX25519,
    criptografarPara: criptografarPara,
    decifrar: decifrar,
    gerarChaveSorteador: gerarChaveSorteador,
    analisarChaveSorteador: analisarChaveSorteador,
    impressaoChaveSorteador: impressaoChaveSorteador,
    trancarComChave: trancarComChave,
    abrirComChave: abrirComChave,
    analisarChavePublica: analisarChavePublica,
    analisarChavePrivada: analisarChavePrivada,
    classificarChave: classificarChave
  };
});
