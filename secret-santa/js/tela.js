"use strict";

/*
 * Esta parte desenha as telas. Ela não faz conta de criptografia nem decide
 * regra de sorteio: só mostra as coisas e chama as outras partes.
 *
 * A navegação usa o pedaço depois do "#" no endereço. Assim o site funciona
 * igual em file://, em localhost e no GitHub Pages, sem servidor e sem build.
 */

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica(
      require("./criptografia.js"),
      require("./sorteio.js"),
      require("./estado.js")
    );
  } else {
    raiz.Tela = fabrica(raiz.Criptografia, raiz.Sorteio, raiz.Estado);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (
  Criptografia,
  Sorteio,
  Estado
) {
  var estado = Estado.carregar();
  var conteudoApp = null;
  var urlDoAppEditado = "";
  var avisoGlobal = "";
  var registroAtualizacao = null;
  var recarregarAoAtivar = false;

  function criar(tag, opcoes, filhos) {
    var elemento = document.createElement(tag);
    opcoes = opcoes || {};
    if (opcoes.classe) {
      elemento.className = opcoes.classe;
    }
    if (opcoes.texto !== undefined) {
      elemento.textContent = opcoes.texto;
    }
    if (opcoes.tipo) {
      elemento.type = opcoes.tipo;
    }
    if (opcoes.valor !== undefined) {
      elemento.value = opcoes.valor;
    }
    if (opcoes.placeholder !== undefined) {
      elemento.placeholder = opcoes.placeholder;
    }
    if (opcoes.id) {
      elemento.id = opcoes.id;
    }
    if (opcoes.nome) {
      elemento.name = opcoes.nome;
    }
    if (opcoes.hidden) {
      elemento.hidden = true;
    }
    if (opcoes.atributos) {
      Object.keys(opcoes.atributos).forEach(function (chave) {
        elemento.setAttribute(chave, opcoes.atributos[chave]);
      });
    }
    if (opcoes.aria) {
      Object.keys(opcoes.aria).forEach(function (chave) {
        elemento.setAttribute("aria-" + chave, opcoes.aria[chave]);
      });
    }
    if (opcoes.eventos) {
      Object.keys(opcoes.eventos).forEach(function (nome) {
        elemento.addEventListener(nome, opcoes.eventos[nome]);
      });
    }
    if (filhos !== undefined && filhos !== null) {
      (Array.isArray(filhos) ? filhos : [filhos]).forEach(function (filho) {
        if (filho === null || filho === undefined || filho === false) {
          return;
        }
        elemento.appendChild(
          typeof filho === "string" ? document.createTextNode(filho) : filho
        );
      });
    }
    return elemento;
  }

  function paragrafo(texto, classe) {
    return criar("p", { texto: texto, classe: classe || "" });
  }

  function titulo(nivel, texto, classe) {
    return criar("h" + nivel, { texto: texto, classe: classe || "" });
  }

  function botao(texto, aoClicar, classe) {
    return criar("button", {
      texto: texto,
      tipo: "button",
      classe: "botao " + (classe || ""),
      eventos: { click: aoClicar }
    });
  }

  function campo(id, rotulo, controle, dica) {
    var filhos = [
      criar("label", { texto: rotulo, atributos: { for: id } }),
      controle
    ];
    if (dica) {
      filhos.push(paragrafo(dica, "dica"));
    }
    return criar("div", { classe: "campo" }, filhos);
  }

  function status(classe) {
    return criar("p", {
      classe: "status" + (classe ? " " + classe : ""),
      atributos: { role: "status" },
      aria: { live: "polite" }
    });
  }

  function chevron() {
    var espaco = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(espaco, "svg");
    svg.setAttribute("class", "chevron");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var caminho = document.createElementNS(espaco, "path");
    caminho.setAttribute("d", "M9 5l7 7-7 7");
    caminho.setAttribute("fill", "none");
    caminho.setAttribute("stroke", "currentColor");
    caminho.setAttribute("stroke-width", "2");
    caminho.setAttribute("stroke-linecap", "round");
    caminho.setAttribute("stroke-linejoin", "round");
    svg.appendChild(caminho);
    return svg;
  }

  function definirStatus(elemento, texto, erro) {
    elemento.textContent = texto;
    elemento.classList.toggle("erro", !!erro);
  }

  function mostrarErro(elemento, erro) {
    definirStatus(
      elemento,
      erro && erro.message ? erro.message : String(erro),
      true
    );
  }

  function copiar(texto, elementoStatus) {
    if (!texto) {
      definirStatus(elementoStatus, "Nada para copiar.", true);
      return;
    }
    var terminou = function (ok) {
      definirStatus(elementoStatus, ok ? "Copiado." : "Não deu para copiar. Selecione e copie à mão.", !ok);
      if (ok) {
        setTimeout(function () {
          if (elementoStatus.textContent === "Copiado.") {
            elementoStatus.textContent = "";
          }
        }, 2000);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        navigator.clipboard.writeText(texto).then(
          function () {
            terminou(true);
          },
          function () {
            terminou(copiarNaMarra(texto));
          }
        );
        return;
      } catch (erro) {
        terminou(copiarNaMarra(texto));
        return;
      }
    }
    terminou(copiarNaMarra(texto));
  }

  function copiarNaMarra(texto) {
    try {
      var ajudante = document.createElement("textarea");
      ajudante.value = texto;
      ajudante.setAttribute("readonly", "");
      ajudante.style.position = "fixed";
      ajudante.style.opacity = "0";
      document.body.appendChild(ajudante);
      ajudante.select();
      var copiou = document.execCommand("copy");
      document.body.removeChild(ajudante);
      return copiou;
    } catch (erro) {
      return false;
    }
  }

  function baixarArquivo(nome, conteudo) {
    var blob = new Blob([conteudo], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = nome;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function urlParaLinks() {
    return (urlDoAppEditado || Estado.urlAtual()).replace(/#.*$/, "");
  }

  function salvar() {
    return Estado.salvar(estado);
  }

  function irPara(destino) {
    if (window.location.hash === destino) {
      renderizar();
      return;
    }
    window.location.hash = destino;
  }

  function lerRota() {
    var bruto = String(window.location.hash || "").replace(/^#/, "");
    if (!bruto) {
      return { tipo: "inicio" };
    }
    if (bruto.charAt(0) !== "/") {
      var carga = bruto;
      try {
        carga = decodeURIComponent(bruto);
      } catch (erro) {
        carga = bruto;
      }
      return { tipo: "sorteado", carga: carga };
    }
    var partes = bruto.split("/").filter(function (parte) {
      return parte.length > 0;
    });
    if (partes[0] === "metodo") {
      return { tipo: "metodo" };
    }
    if (partes[0] === "sorteado") {
      return { tipo: "sorteado", carga: "" };
    }
    if (partes[0] === "sorteador") {
      if (partes[1] === "ano" && partes[2]) {
        return { tipo: "ano", ano: partes[2] };
      }
      if (partes[1] === "anos") {
        return { tipo: "sorteador", aba: "anos" };
      }
      if (partes[1] === "backup") {
        return { tipo: "sorteador", aba: "backup" };
      }
      return { tipo: "sorteador", aba: "pessoas" };
    }
    return { tipo: "inicio" };
  }

  function configurarCabecalho(rota) {
    var voltar = document.getElementById("voltar");
    var destino = "";
    if (rota.tipo === "sorteado" || rota.tipo === "sorteador") {
      destino = "#/";
    } else if (rota.tipo === "ano") {
      destino = "#/sorteador/anos";
    } else if (rota.tipo === "metodo") {
      destino = "#/";
    }
    if (destino) {
      voltar.href = destino;
      voltar.hidden = false;
    } else {
      voltar.hidden = true;
    }
  }

  function temDados() {
    return (
      estado.amigoOculto.pessoas.length > 0 ||
      Object.keys(estado.amigoOculto.anos).length > 0
    );
  }

  function rotuloRegra(regra) {
    if (regra === "todos") {
      return "não repetir par de nenhum ano";
    }
    if (regra === "nenhum") {
      return "só não tirar a si mesmo";
    }
    return "não repetir o ano anterior";
  }

  function formatarData(iso) {
    try {
      return new Date(iso).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short"
      });
    } catch (erro) {
      return iso;
    }
  }

  function telaInicio() {
    var pilha = criar("div", { classe: "pilha" });
    var cartao = criar("section", { classe: "cartao inicio" }, [
      titulo(1, "Você é o sorteador ou o sorteado?", "titulo-principal"),
      paragrafo(
        "Um amigo oculto em que ninguém vê o resultado antes da hora.",
        "subtitulo"
      ),
      criar("div", { classe: "escolhas" }, [
        criar(
          "a",
          {
            classe: "escolha",
            atributos: { href: "#/sorteador/pessoas" }
          },
          [
            criar("span", { classe: "escolha-texto" }, [
              criar("strong", { texto: "Sou o sorteador" }),
              criar("span", {
                texto: "Cadastro as pessoas, as chaves e faço o sorteio."
              })
            ]),
            chevron()
          ]
        ),
        criar(
          "a",
          {
            classe: "escolha",
            atributos: { href: "#/sorteado" }
          },
          [
            criar("span", { classe: "escolha-texto" }, [
              criar("strong", { texto: "Quero ver quem eu tirei" }),
              criar("span", {
                texto: "Uso a minha chave privada para abrir o resultado."
              })
            ]),
            chevron()
          ]
        )
      ]),
      paragrafo(
        "Se você recebeu um link, abra o link: o código já vem preenchido.",
        "dica"
      )
    ]);
    pilha.appendChild(cartao);
    if (temDados()) {
      pilha.appendChild(
        criar("p", { classe: "continuar" }, [
          criar("a", {
            texto: "Continuar como sorteador",
            atributos: { href: "#/sorteador/anos" }
          })
        ])
      );
    }
    return pilha;
  }

  function telaSorteado(cargaInicial) {
    var fragmento = document.createDocumentFragment();
    var guardada = Estado.carregarChaveParticular();
    var chaveAtual = guardada;
    var lembrar;

    fragmento.appendChild(
      paragrafo(
        "Gere a sua chave neste aparelho e use a chave privada para abrir o resultado.",
        "introducao"
      )
    );

    var blocoChave = criar("div", { classe: "bloco-chave", hidden: true });
    var campoPublico = criar("textarea", {
      classe: "chave",
      id: "chave-publica",
      atributos: { readonly: "readonly", spellcheck: "false", rows: "3" }
    });
    var impressao = criar("strong", { texto: "" });
    var campoPrivado = criar("textarea", {
      classe: "chave",
      id: "chave-privada",
      atributos: { readonly: "readonly", spellcheck: "false", rows: "3" }
    });
    var statusCopiaPublica = status("copia");
    var statusCopiaPrivada = status("copia");
    lembrar = criar("input", { tipo: "checkbox", id: "lembrar" });
    lembrar.checked = true;

    var botaoGerar = botao("Gerar minha chave", gerarChave, "primario");
    var statusGerar = status();

    var cartaoChave = criar("section", { classe: "cartao" }, [
      titulo(2, "Sua chave"),
      paragrafo(
        "A chave pública pode ser mostrada para todo mundo. A privada abre o seu resultado e não deve ser enviada para ninguém."
      ),
      botaoGerar,
      statusGerar,
      blocoChave
    ]);

    blocoChave.appendChild(
      criar("div", { classe: "campo" }, [
        criar("label", { texto: "PÚBLICO", atributos: { for: "chave-publica" } }),
        campoPublico,
        criar("p", { classe: "impressao" }, [
          document.createTextNode("Impressão digital: "),
          impressao
        ]),
        criar("p", {
          texto: "Envie só esta chave para quem organiza.",
          classe: "dica"
        }),
        botao("Copiar chave pública", function () {
          copiar(campoPublico.value, statusCopiaPublica);
        }, "secundario"),
        statusCopiaPublica
      ])
    );
    blocoChave.appendChild(
      criar("div", { classe: "campo bloco-privado" }, [
        criar("label", { texto: "PRIVADO", atributos: { for: "chave-privada" } }),
        campoPrivado,
        criar("p", { texto: "não envie para ninguém", classe: "aviso-privado" }),
        criar("p", {
          texto: "Guarde esta chave. Se perdê-la, não dá para abrir o resultado.",
          classe: "dica"
        }),
        botao("Copiar chave privada", function () {
          copiar(campoPrivado.value, statusCopiaPrivada);
        }, "secundario"),
        statusCopiaPrivada
      ])
    );
    var rotuloLembrar = criar("label", { classe: "caixa-marcar", atributos: { for: "lembrar" } }, [
      lembrar,
      criar("span", { texto: "guardar neste navegador" })
    ]);
    var statusLembrar = status();
    blocoChave.appendChild(rotuloLembrar);
    blocoChave.appendChild(
      botao("esquecer", function () {
        Estado.limparChaveParticular();
        chaveAtual = null;
        lembrar.checked = false;
        campoPublico.value = "";
        campoPrivado.value = "";
        impressao.textContent = "";
        blocoChave.hidden = true;
        campoChavePrivada.value = "";
        definirStatus(statusLembrar, "Chave esquecida neste navegador.", false);
        definirBotoes();
      }, "perigo")
    );
    blocoChave.appendChild(statusLembrar);

    function definirBotoes() {
      if (chaveAtual) {
        botaoGerar.classList.remove("primario");
        botaoGerar.classList.add("secundario");
        botaoVer.classList.remove("secundario");
        botaoVer.classList.add("primario");
      } else {
        botaoGerar.classList.remove("secundario");
        botaoGerar.classList.add("primario");
        botaoVer.classList.remove("primario");
        botaoVer.classList.add("secundario");
      }
    }

    function mostrarChave() {
      if (!chaveAtual) {
        blocoChave.hidden = true;
        return;
      }
      campoPublico.value = chaveAtual.publica;
      campoPrivado.value = chaveAtual.privada;
      impressao.textContent = chaveAtual.impressao || "";
      blocoChave.hidden = false;
      if (chaveAtual.privada) {
        campoChavePrivada.value = chaveAtual.privada;
      }
      definirBotoes();
    }

    function salvarSeMarcado() {
      if (lembrar.checked && chaveAtual) {
        Estado.salvarChaveParticular(chaveAtual);
      }
    }

    async function gerarChave() {
      botaoGerar.disabled = true;
      definirStatus(statusGerar, "Gerando a chave...", false);
      try {
        chaveAtual = await Criptografia.gerarPar();
        mostrarChave();
        salvarSeMarcado();
        definirStatus(
          statusGerar,
          "Chave gerada. Envie só a chave pública.",
          false
        );
      } catch (erro) {
        mostrarErro(
          statusGerar,
          new Error("Não deu para gerar a chave neste navegador. Use um navegador atualizado.")
        );
      } finally {
        botaoGerar.disabled = false;
      }
    }

    lembrar.addEventListener("change", function () {
      if (lembrar.checked && chaveAtual) {
        Estado.salvarChaveParticular(chaveAtual);
        definirStatus(statusLembrar, "Chave guardada neste navegador.", false);
      } else {
        Estado.limparChaveParticular();
        definirStatus(statusLembrar, "A chave não será guardada.", false);
      }
    });

    var cartaoResultado = criar("section", { classe: "cartao" });
    var campoCarga = criar("textarea", {
      classe: "chave",
      id: "codigo",
      valor: cargaInicial || "",
      atributos: { spellcheck: "false", rows: "5", autocapitalize: "characters" }
    });
    var campoChavePrivada = criar("textarea", {
      classe: "chave",
      id: "chave-privada-recebida",
      valor: guardada ? guardada.privada : "",
      atributos: { spellcheck: "false", rows: "5", autocapitalize: "characters" }
    });
    var statusVer = status();
    var caixaResultado = criar("div", {
      classe: "resultado",
      hidden: true,
      aria: { live: "polite" }
    }, [
      paragrafo("RESULTADO", "rotulo"),
      criar("p", { classe: "texto-resultado", texto: "" })
    ]);
    var botaoVer = botao("Ver", verResultado, "secundario");

    cartaoResultado.appendChild(titulo(2, "Ver quem eu tirei"));
    cartaoResultado.appendChild(
      campo(
        "codigo",
        "CÓDIGO",
        campoCarga,
        "O link que chegou no WhatsApp traz este código depois do #."
      )
    );
    cartaoResultado.appendChild(
      campo("chave-privada-recebida", "SUA CHAVE PRIVADA", campoChavePrivada)
    );
    cartaoResultado.appendChild(botaoVer);
    cartaoResultado.appendChild(statusVer);
    cartaoResultado.appendChild(caixaResultado);
    cartaoResultado.appendChild(
      paragrafo(
        "A chave privada não sai do seu aparelho. Nada é enviado para nenhum servidor.",
        "dica"
      )
    );

    async function verResultado() {
      caixaResultado.hidden = true;
      definirStatus(statusVer, "", false);
      if (!campoCarga.value.trim()) {
        definirStatus(statusVer, "O link ou o código está incompleto.", true);
        return;
      }
      if (!campoChavePrivada.value.trim()) {
        definirStatus(statusVer, "Cole a sua chave privada para abrir.", false);
        return;
      }
      definirStatus(statusVer, "Abrindo...", false);
      try {
        var texto = await Criptografia.decifrar(
          campoCarga.value,
          campoChavePrivada.value
        );
        caixaResultado.querySelector(".texto-resultado").textContent = texto;
        caixaResultado.hidden = false;
        definirStatus(statusVer, "", false);
      } catch (erro) {
        if (erro && erro.codigo === "malformado") {
          definirStatus(statusVer, "O link ou o código está incompleto.", true);
        } else {
          definirStatus(
            statusVer,
            "Não deu para abrir com essa chave. Confira se é a chave privada que você salvou.",
            true
          );
        }
      }
    }

    if (guardada) {
      lembrar.checked = true;
      mostrarChave();
    } else {
      definirBotoes();
    }

    fragmento.appendChild(cartaoChave);
    fragmento.appendChild(cartaoResultado);
    fragmento.appendChild(
      paragrafo(
        "Quer entender o que acontece por dentro? Leia o Método.",
        "dica"
      )
    );

    if (cargaInicial && guardada && guardada.privada) {
      setTimeout(verResultado, 0);
    }

    return fragmento;
  }

  async function telaSorteador(aba) {
    var fragmento = document.createDocumentFragment();
    var abas = [
      ["pessoas", "Pessoas"],
      ["anos", "Anos"],
      ["backup", "Backup"]
    ];
    var barra = criar("nav", {
      classe: "abas",
      aria: { label: "Seções do sorteador" }
    });
    abas.forEach(function (item) {
      var ativo = item[0] === aba;
      barra.appendChild(
        criar("a", {
          texto: item[1],
          classe: "aba" + (ativo ? " ativa" : ""),
          atributos: { href: "#/sorteador/" + item[0] },
          aria: ativo ? { current: "page" } : {}
        })
      );
    });
    fragmento.appendChild(barra);
    if (aba === "anos") {
      fragmento.appendChild(telaAnos());
    } else if (aba === "backup") {
      fragmento.appendChild(telaBackup());
    } else {
      fragmento.appendChild(await telaPessoas());
    }
    return fragmento;
  }

  async function telaPessoas() {
    var amigo = estado.amigoOculto;
    var fragmento = document.createDocumentFragment();
    var statusAdicionar = status();
    var statusNomeGrupo = status();

    var campoNomeGrupo = criar("input", {
      tipo: "text",
      id: "nome-grupo",
      valor: amigo.nome,
      atributos: { autocomplete: "off", maxlength: "60" }
    });
    campoNomeGrupo.addEventListener("change", function () {
      amigo.nome = campoNomeGrupo.value.trim() || "Meu grupo";
      campoNomeGrupo.value = amigo.nome;
      salvar();
      definirStatus(statusNomeGrupo, "Nome do grupo salvo.", false);
    });

    fragmento.appendChild(titulo(1, "Pessoas", "titulo-principal"));
    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        campo("nome-grupo", "NOME DO GRUPO", campoNomeGrupo),
        statusNomeGrupo,
        paragrafo(
          "As chaves cadastradas aqui são reaproveitadas nos próximos anos. Se alguém perder a chave e gerar outra, atualize aqui. As mensagens de anos já sorteados continuam presas à chave antiga; isso não é problema, porque elas já foram abertas.",
          "dica"
        )
      ])
    );

    var campoNovaPessoa = criar("input", {
      tipo: "text",
      id: "nova-pessoa",
      atributos: { autocomplete: "off", maxlength: "40" }
    });
    var botaoAdicionar = botao(
      "Adicionar pessoa",
      function () {
        try {
          Estado.adicionarPessoa(amigo, campoNovaPessoa.value);
          if (salvar()) {
            irPara("#/sorteador/pessoas");
          }
        } catch (erro) {
          mostrarErro(statusAdicionar, erro);
        }
      },
      "primario"
    );
    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        titulo(2, "Adicionar pessoa"),
        campo(
          "nova-pessoa",
          "NOME",
          campoNovaPessoa,
          "Use o primeiro nome, igual ao que o grupo usa. Se tiver outra pessoa com o mesmo nome, coloque também o sobrenome."
        ),
        botaoAdicionar,
        statusAdicionar
      ])
    );

    if (amigo.pessoas.length === 0) {
      fragmento.appendChild(
        criar("section", { classe: "cartao" }, [
          paragrafo("Nenhuma pessoa cadastrada. Adicione a primeira.", "vazio")
        ])
      );
      return fragmento;
    }

    var statusChaves = await Estado.statusChavesDoGrupo(amigo);
    var mapaStatus = {};
    statusChaves.forEach(function (item) {
      mapaStatus[item.nome] = item;
    });
    var lista = criar("section", { classe: "cartao" }, [
      titulo(2, "Chaves públicas"),
      paragrafo(
        "Confirme a impressão digital com a pessoa se quiser mais certeza. A mesma chave não pode ser usada por duas pessoas.",
        "dica"
      )
    ]);
    amigo.pessoas.forEach(function (pessoa) {
      var info = mapaStatus[pessoa.nome] || {
        recebida: false,
        impressao: ""
      };
      var statusLinha = status();
      var campoChave = criar("input", {
        tipo: "text",
        classe: "chave",
        id: "chave-" + pessoa.nome.replace(/\s+/g, "-").toLowerCase(),
        valor: pessoa.chavePublica,
        placeholder: "cole aqui a chave pública",
        atributos: { autocomplete: "off", spellcheck: "false" }
      });
      var selo = criar("span", {
        classe: "selo" + (info.recebida ? " recebida" : ""),
        texto: info.recebida ? "chave recebida" : "falta a chave"
      });
      var linha = criar("div", { classe: "pessoa" }, [
        criar("div", { classe: "pessoa-topo" }, [
          criar("strong", { texto: pessoa.nome }),
          selo
        ]),
        campo(
          "chave-" + pessoa.nome.replace(/\s+/g, "-").toLowerCase(),
          "CHAVE PÚBLICA",
          campoChave
        ),
        paragrafo(
          info.impressao
            ? "Impressão digital: " + info.impressao
            : "Sem chave pública.",
          "impressao"
        ),
        statusLinha,
        botao(
          "Remover",
          function () {
            if (
              !window.confirm(
                "Remover " +
                  pessoa.nome +
                  " do grupo? Os anos já sorteados não mudam."
              )
            ) {
              return;
            }
            Estado.removerPessoa(amigo, pessoa.nome);
            salvar();
            irPara("#/sorteador/pessoas");
          },
          "perigo"
        )
      ]);
      campoChave.addEventListener("change", function () {
        try {
          Estado.atualizarChavePessoa(amigo, pessoa.nome, campoChave.value);
          if (salvar()) {
            irPara("#/sorteador/pessoas");
          }
        } catch (erro) {
          mostrarErro(statusLinha, erro);
        }
      });
      lista.appendChild(linha);
    });
    fragmento.appendChild(lista);
    return fragmento;
  }

  function telaAnos() {
    var fragmento = document.createDocumentFragment();
    var statusNovoAno = status();
    var statusUrl = status();

    var campoUrl = criar("input", {
      tipo: "url",
      id: "url-app",
      valor: urlDoAppEditado || Estado.urlAtual(),
      atributos: { autocomplete: "off", spellcheck: "false" }
    });
    campoUrl.addEventListener("change", function () {
      urlDoAppEditado = campoUrl.value.trim();
      definirStatus(
        statusUrl,
        "Endereço usado nesta sessão. Ele não entra no backup.",
        false
      );
    });

    fragmento.appendChild(titulo(1, "Anos", "titulo-principal"));
    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        campo(
          "url-app",
          "ENDEREÇO DESTA PÁGINA PARA OS LINKS",
          campoUrl,
          "Em file://, troque pelo endereço publicado. Este campo vale só nesta sessão."
        ),
        statusUrl
      ])
    );

    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        botao(
          "Novo ano",
          function () {
            try {
              var ano = Estado.proximoAno(estado);
              Estado.adicionarAno(estado, ano);
              if (salvar()) {
                irPara("#/sorteador/ano/" + ano);
              }
            } catch (erro) {
              mostrarErro(statusNovoAno, erro);
            }
          },
          "primario"
        ),
        statusNovoAno,
        paragrafo(
          "O novo ano copia as pessoas e as chaves que estão no grupo agora.",
          "dica"
        )
      ])
    );

    var anos = Object.keys(estado.amigoOculto.anos)
      .map(Number)
      .sort(function (a, b) {
        return b - a;
      });
    if (anos.length === 0) {
      fragmento.appendChild(
        criar("section", { classe: "cartao" }, [
          paragrafo("Nenhum ano cadastrado. Crie o primeiro.", "vazio")
        ])
      );
      return fragmento;
    }

    var lista = criar("div", { classe: "lista-anos" });
    anos.forEach(function (ano) {
      var registro = estado.amigoOculto.anos[String(ano)];
      var data = registro.sorteadoEm
        ? "sorteado em " + formatarData(registro.sorteadoEm)
        : "ainda não sorteado";
      lista.appendChild(
        criar(
          "a",
          {
            classe: "ano-cartao",
            atributos: { href: "#/sorteador/ano/" + ano }
          },
          [
            criar("span", { classe: "ano-cartao-texto" }, [
              criar("strong", { texto: "Ano " + ano }),
              criar("span", {
                texto:
                  registro.participantes.length +
                  " pessoas · " +
                  rotuloRegra(registro.regra)
              }),
              criar("span", { texto: data, classe: "dica" })
            ]),
            chevron()
          ]
        )
      );
    });
    fragmento.appendChild(lista);
    return fragmento;
  }

  async function telaAno(anoParam) {
    var ano = Number(anoParam);
    var registro = Estado.obterAno(estado, ano);
    var fragmento = document.createDocumentFragment();
    if (!registro) {
      fragmento.appendChild(
        criar("section", { classe: "cartao" }, [
          titulo(1, "Ano não encontrado", "titulo-principal"),
          paragrafo("Esse ano não está cadastrado neste navegador.", "vazio"),
          criar("p", {}, [
            criar("a", {
              texto: "Voltar para Anos",
              atributos: { href: "#/sorteador/anos" }
            })
          ])
        ])
      );
      return fragmento;
    }

    fragmento.appendChild(titulo(1, "Ano " + ano, "titulo-principal"));

    if (registro.sorteadoEm) {
      fragmento.appendChild(await telaAnoDesenhado(ano, registro));
    } else {
      fragmento.appendChild(await telaAnoAntesDoSorteio(ano, registro));
    }
    return fragmento;
  }

  async function telaAnoDesenhado(ano, registro) {
    var fragmento = document.createDocumentFragment();
    var statusRevelar = status();
    var statusApagar = status();
    var caixaRevelada = criar("div", { classe: "resultado-revelado", hidden: true });

    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        paragrafo(
          "Este ano já foi sorteado. As mensagens estão prontas e não podem ser refeitas.",
          "destaque"
        ),
        paragrafo(
          "Regra: " +
            rotuloRegra(registro.regra) +
            " · " +
            formatarData(registro.sorteadoEm),
          "dica"
        ),
        criar("p", {
          texto:
            "O endereço usado nos links é " +
            urlParaLinks() +
            ". Para trocar, ajuste em Anos.",
          classe: "dica"
        })
      ])
    );

    var statusChaves = await Estado.statusChavesDoAno(registro);
    var mapaStatus = {};
    statusChaves.forEach(function (item) {
      mapaStatus[item.nome] = item;
    });

    var lista = criar("section", { classe: "cartao" }, [
      titulo(2, "Mensagens prontas"),
      paragrafo(
        "Cada pessoa tem uma mensagem e um link. O site não mostra quem tirou quem.",
        "dica"
      )
    ]);

    registro.participantes.forEach(function (nome) {
      var info = mapaStatus[nome] || {
        recebida: false,
        impressao: ""
      };
      var statusCopia = status("copia");
      var carga = registro.payloads[nome] || "";
      var linha = criar("div", { classe: "pessoa" }, [
        criar("div", { classe: "pessoa-topo" }, [
          criar("strong", { texto: nome }),
          criar("span", {
            classe: "selo recebida",
            texto: info.impressao
              ? "impressão " + info.impressao
              : "sem impressão"
          })
        ]),
        criar("div", { classe: "acoes" }, [
          botao(
            "Copiar mensagem",
            function () {
              copiar(
                Sorteio.montarMensagem({
                  ano: ano,
                  paragrafo: Sorteio.PARAGRAFO_PADRAO,
                  urlDoApp: urlParaLinks(),
                  carga: carga
                }),
                statusCopia
              );
            },
            "secundario"
          ),
          botao(
            "Copiar link",
            function () {
              copiar(Sorteio.montarLink(urlParaLinks(), carga), statusCopia);
            },
            "secundario"
          )
        ]),
        statusCopia,
        criar("details", { classe: "detalhes" }, [
          criar("summary", { texto: "Código da mensagem" }),
          criar("textarea", {
            classe: "chave",
            valor: carga,
            atributos: { readonly: "readonly", spellcheck: "false", rows: "4" }
          })
        ])
      ]);
      lista.appendChild(linha);
    });
    fragmento.appendChild(lista);

    var zonaPerigo = criar("section", { classe: "cartao zona-perigo" }, [
      titulo(2, "Zona de perigo"),
      paragrafo(
        "Estas ações estragam a surpresa ou apagam dados. Só use depois da troca.",
        "aviso-perigo"
      )
    ]);

    var campoConfirmarRevelar = criar("input", {
      tipo: "text",
      id: "confirmar-revelar",
      placeholder: "digite o ano para confirmar",
      atributos: { autocomplete: "off", inputmode: "numeric" }
    });
    var botaoRevelar = botao(
      "Revelar resultado",
      async function () {
        if (campoConfirmarRevelar.value.trim() !== String(ano)) {
          definirStatus(statusRevelar, "Digite o ano para confirmar.", true);
          return;
        }
        try {
          var mapa = await Estado.derivarMapaDoAno(estado, ano);
          caixaRevelada.textContent = "";
          registro.participantes.forEach(function (nome) {
            caixaRevelada.appendChild(
              paragrafo(nome + " → " + mapa[nome], "linha-revelada")
            );
          });
          caixaRevelada.hidden = false;
          definirStatus(
            statusRevelar,
            "Resultado revelado. Ele não foi guardado.",
            false
          );
        } catch (erro) {
          mostrarErro(statusRevelar, erro);
        }
      },
      "perigo"
    );
    zonaPerigo.appendChild(
      criar("div", { classe: "bloco-perigo" }, [
        paragrafo(
          "Revelar mostra quem tirou quem e estraga a brincadeira.",
          "aviso-perigo"
        ),
        campo(
          "confirmar-revelar",
          "DIGITE O ANO PARA REVELAR",
          campoConfirmarRevelar
        ),
        botaoRevelar,
        statusRevelar,
        caixaRevelada
      ])
    );

    var campoConfirmarApagar = criar("input", {
      tipo: "text",
      id: "confirmar-apagar",
      placeholder: "digite o ano para confirmar",
      atributos: { autocomplete: "off", inputmode: "numeric" }
    });
    zonaPerigo.appendChild(
      criar("div", { classe: "bloco-perigo" }, [
        paragrafo(
          "Apagar o ano remove as mensagens e a semente dele. Não dá para desfazer.",
          "aviso-perigo"
        ),
        campo(
          "confirmar-apagar",
          "DIGITE O ANO PARA APAGAR",
          campoConfirmarApagar
        ),
        botao(
          "Apagar ano",
          function () {
            if (campoConfirmarApagar.value.trim() !== String(ano)) {
              definirStatus(statusApagar, "Digite o ano para confirmar.", true);
              return;
            }
            delete estado.amigoOculto.anos[String(ano)];
            salvar();
            irPara("#/sorteador/anos");
          },
          "perigo"
        ),
        statusApagar
      ])
    );
    fragmento.appendChild(zonaPerigo);
    return fragmento;
  }

  async function telaAnoAntesDoSorteio(ano, registro) {
    var fragmento = document.createDocumentFragment();
    var statusParticipantes = status();
    var statusSortear = status();

    var areaParticipantes = criar("textarea", {
      classe: "chave",
      id: "participantes-ano",
      valor: registro.participantes.join("\n"),
      atributos: { rows: "7", spellcheck: "false" }
    });
    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        titulo(2, "Participantes deste ano"),
        paragrafo(
          "Esta é a lista copiada do grupo quando o ano foi criado. Você pode ajustar antes do sorteio.",
          "dica"
        ),
        campo(
          "participantes-ano",
          "PARTICIPANTES (UM NOME POR LINHA)",
          areaParticipantes
        ),
        botao(
          "Salvar participantes",
          function () {
            try {
              Estado.atualizarParticipantesDoAno(
                registro,
                areaParticipantes.value.split("\n")
              );
              if (salvar()) {
                irPara("#/sorteador/ano/" + ano);
              }
            } catch (erro) {
              mostrarErro(statusParticipantes, erro);
            }
          },
          "secundario"
        ),
        statusParticipantes
      ])
    );

    var statusChaves = await Estado.statusChavesDoAno(registro);
    var mapaStatus = {};
    statusChaves.forEach(function (item) {
      mapaStatus[item.nome] = item;
    });
    var secaoChaves = criar("section", { classe: "cartao" }, [
      titulo(2, "Chaves públicas"),
      paragrafo(
        "Cole a chave que a pessoa mandou no WhatsApp. Confirme a impressão digital com ela se quiser mais certeza.",
        "dica"
      )
    ]);
    registro.participantes.forEach(function (nome) {
      var info = mapaStatus[nome] || { recebida: false, impressao: "" };
      var statusLinha = status();
      var campoChave = criar("input", {
        tipo: "text",
        classe: "chave",
        id: "chave-ano-" + nome.replace(/\s+/g, "-").toLowerCase(),
        valor: registro.chaves[nome] || "",
        placeholder: "cole aqui a chave pública",
        atributos: { autocomplete: "off", spellcheck: "false" }
      });
      var selo = criar("span", {
        classe: "selo" + (info.recebida ? " recebida" : ""),
        texto: info.recebida ? "chave recebida" : "falta a chave"
      });
      campoChave.addEventListener("change", function () {
        try {
          Estado.atualizarChaveDoAno(registro, nome, campoChave.value);
          if (salvar()) {
            irPara("#/sorteador/ano/" + ano);
          }
        } catch (erro) {
          mostrarErro(statusLinha, erro);
        }
      });
      secaoChaves.appendChild(
        criar("div", { classe: "pessoa" }, [
          criar("div", { classe: "pessoa-topo" }, [
            criar("strong", { texto: nome }),
            selo
          ]),
          campo(
            "chave-" + nome.replace(/\s+/g, "-").toLowerCase(),
            "CHAVE PÚBLICA",
            campoChave
          ),
          paragrafo(
            info.impressao
              ? "Impressão digital: " + info.impressao
              : "Sem chave pública.",
            "impressao"
          ),
          statusLinha
        ])
      );
    });
    fragmento.appendChild(secaoChaves);

    var seletorRegra = criar("select", { classe: "seletor", id: "regra-ano" });
    [
      ["ano-anterior", "Não repetir o par do ano imediatamente anterior"],
      ["todos", "Não repetir par de nenhum ano cadastrado"],
      ["nenhum", "Só não tirar a si mesmo"]
    ].forEach(function (opcao) {
      var item = criar("option", {
        texto: opcao[1],
        valor: opcao[0]
      });
      if (registro.regra === opcao[0]) {
        item.selected = true;
      }
      seletorRegra.appendChild(item);
    });
    seletorRegra.addEventListener("change", function () {
      registro.regra = seletorRegra.value;
      salvar();
    });

    var validacao = Estado.podeSortear(registro);
    var avisoSorteio = criar("p", {
      classe: "dica" + (validacao.ok ? "" : " erro"),
      texto: validacao.ok
        ? "Tudo pronto: todas as pessoas têm chave pública válida."
        : validacao.motivo
    });
    var botaoSortear = botao(
      "Sortear",
      async function () {
        var conferencia = Estado.podeSortear(registro);
        if (!conferencia.ok) {
          definirStatus(statusSortear, conferencia.motivo, true);
          return;
        }
        if (
          !window.confirm(
            "Sortear agora? Depois de sortear, as mensagens ficam travadas."
          )
        ) {
          return;
        }
        botaoSortear.disabled = true;
        definirStatus(statusSortear, "Sorteando...", false);
        try {
          var semente = Criptografia.sementeAleatoria();
          var anteriores = await Estado.mapasAnteriores(estado, ano);
          var resultado = await Sorteio.sortear({
            semente: semente,
            participantes: registro.participantes,
            chaves: registro.chaves,
            regra: registro.regra,
            mapasAnteriores: anteriores
          });
          Estado.registrarSorteioDoAno(registro, {
            semente: semente,
            cargas: resultado.cargas
          });
          salvar();
          irPara("#/sorteador/ano/" + ano);
        } catch (erro) {
          mostrarErro(statusSortear, erro);
          botaoSortear.disabled = false;
        }
      },
      "primario"
    );

    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        titulo(2, "Regra"),
        campo("regra-ano", "REGRA PARA NÃO REPETIR PARES", seletorRegra),
        avisoSorteio,
        botaoSortear,
        statusSortear,
        paragrafo(
          "O site não mostra o resultado. Ele só cria as mensagens trancadas.",
          "dica"
        )
      ])
    );
    return fragmento;
  }

  function telaBackup() {
    var fragmento = document.createDocumentFragment();
    var statusExportar = status();
    var statusImportar = status();
    fragmento.appendChild(titulo(1, "Backup", "titulo-principal"));
    if (avisoGlobal) {
      fragmento.appendChild(
        criar("section", { classe: "cartao" }, [
          paragrafo(avisoGlobal, "destaque")
        ])
      );
      avisoGlobal = "";
    }
    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        titulo(2, "Guardar uma cópia"),
        paragrafo(
          "O backup contém o grupo inteiro, as chaves públicas, as mensagens e as sementes. Quem tiver o arquivo pode refazer o sorteio e ver os pares. Guarde com cuidado.",
          "aviso-perigo"
        ),
        botao(
          "Exportar backup",
          function () {
            baixarArquivo(
              "relevador-amigo-oculto-backup.json",
              Estado.exportarBackup(estado)
            );
            definirStatus(
              statusExportar,
              "Backup exportado. Guarde o arquivo.",
              false
            );
          },
          "primario"
        ),
        statusExportar,
        paragrafo(
          "O backup não inclui a chave privada pessoal guardada neste navegador.",
          "dica"
        )
      ])
    );

    var campoArquivo = criar("input", {
      tipo: "file",
      id: "arquivo-backup",
      atributos: { accept: ".json,application/json" }
    });
    campoArquivo.addEventListener("change", function () {
      var arquivo = campoArquivo.files && campoArquivo.files[0];
      if (!arquivo) {
        return;
      }
      var leitor = new FileReader();
      leitor.onload = function () {
        try {
          var importado = Estado.importarBackup(String(leitor.result || ""));
          if (
            !window.confirm(
              "Substituir os dados atuais pelo backup? As pessoas e os anos de agora serão trocados."
            )
          ) {
            return;
          }
          estado = importado;
          salvar();
          avisoGlobal = "Backup importado.";
          irPara("#/sorteador/backup");
        } catch (erro) {
          mostrarErro(statusImportar, erro);
        }
      };
      leitor.onerror = function () {
        definirStatus(statusImportar, "Não deu para ler o arquivo.", true);
      };
      leitor.readAsText(arquivo);
    });

    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        titulo(2, "Restaurar um backup"),
        paragrafo(
          "O arquivo é validado antes de substituir qualquer coisa. Nada é trocado sem a sua confirmação.",
          "dica"
        ),
        criar("div", { classe: "campo" }, [
          criar("label", { texto: "ARQUIVO DE BACKUP", atributos: { for: "arquivo-backup" } }),
          campoArquivo
        ]),
        statusImportar
      ])
    );
    return fragmento;
  }

  function telaMetodo() {
    var pagina = criar("section", { classe: "pagina-metodo" });
    pagina.appendChild(titulo(1, "Como funciona"));
    pagina.appendChild(
      paragrafo(
        "Este é um amigo oculto em que ninguém vê o resultado antes da hora — nem quem organiza. Tudo acontece no seu navegador: o site não envia nada para nenhum servidor."
      )
    );

    var indice = criar("nav", { classe: "metodo-indice", aria: { label: "Índice do método" } });
    [
      ["metodo-1", "1. Duas chaves por pessoa"],
      ["metodo-2", "2. A mensagem é trancada no cadeado"],
      ["metodo-3", "3. O que chega no WhatsApp"],
      ["metodo-4", "4. E o sorteio?"],
      ["metodo-5", "5. Dá para conferir depois"],
      ["metodo-6", "6. O que fica guardado"],
      ["metodo-7", "7. Dúvidas comuns"]
    ].forEach(function (item) {
      indice.appendChild(
        criar("button", {
          texto: item[1],
          classe: "indice-item",
          tipo: "button",
          eventos: {
            click: function () {
              var alvo = document.getElementById(item[0]);
              if (alvo) {
                alvo.scrollIntoView();
              }
            }
          }
        })
      );
    });
    pagina.appendChild(indice);

    pagina.appendChild(
      criar("section", { classe: "metodo-secao", id: "metodo-1" }, [
        titulo(2, "1. Duas chaves por pessoa"),
        paragrafo(
          "Quem participa gera, no próprio celular, um par de chaves. A pública é como um cadeado aberto: pode ser mostrada para todo mundo. A privada é a única chave que abre esse cadeado: fica com a pessoa e não é enviada para ninguém."
        )
      ])
    );
    pagina.appendChild(
      criar("section", { classe: "metodo-secao", id: "metodo-2" }, [
        titulo(2, "2. A mensagem é trancada no cadeado"),
        paragrafo(
          "O organizador tranca o resultado de cada pessoa com a chave pública dela. Depois de trancada, a mensagem só abre com a chave privada correspondente. Como só a pessoa tem essa chave, só ela abre — nem o organizador."
        ),
        criar("div", { classe: "fluxo", aria: { label: "Do cadeado ao resultado" } }, [
          criar("span", { classe: "fluxo-passo", texto: "chave pública" }),
          criar("span", { classe: "fluxo-seta", texto: "→" }),
          criar("span", { classe: "fluxo-passo", texto: "mensagem trancada" }),
          criar("span", { classe: "fluxo-seta", texto: "→" }),
          criar("span", { classe: "fluxo-passo", texto: "chave privada" }),
          criar("span", { classe: "fluxo-seta", texto: "→" }),
          criar("span", { classe: "fluxo-passo", texto: "resultado" })
        ])
      ])
    );
    pagina.appendChild(
      criar("section", { classe: "metodo-secao", id: "metodo-3" }, [
        titulo(2, "3. O que chega no WhatsApp"),
        paragrafo(
          "Chega um link com um pacote de letras e números. Esse pacote já tem tudo o que é preciso para abrir, menos a chave privada. Sem ela, o conteúdo é só letra e número sem sentido."
        )
      ])
    );
    pagina.appendChild(
      criar("section", { classe: "metodo-secao", id: "metodo-4" }, [
        titulo(2, "4. E o sorteio?"),
        paragrafo(
          "O site sorteia no navegador de quem organiza e não mostra o resultado. Ele garante que ninguém tira a si mesmo e respeita a regra escolhida para não repetir os anos anteriores."
        )
      ])
    );
    pagina.appendChild(
      criar("section", { classe: "metodo-secao", id: "metodo-5" }, [
        titulo(2, "5. Dá para conferir depois"),
        paragrafo(
          "O código é aberto: qualquer pessoa pode ler. O backup guarda a semente do sorteio, e com ela o sorteio inteiro pode ser refeito e comparado com as mensagens que foram enviadas. É assim que o grupo audita."
        )
      ])
    );
    pagina.appendChild(
      criar("section", { classe: "metodo-secao", id: "metodo-6" }, [
        titulo(2, "6. O que fica guardado"),
        paragrafo(
          "Só no seu aparelho: as pessoas, as chaves públicas, os anos e os pacotes. Nada vai para a internet. Por isso existe o backup: para trocar de celular ou guardar os anos, exporte o arquivo."
        )
      ])
    );

    var duvidas = criar("section", { classe: "metodo-secao", id: "metodo-7" }, [
      titulo(2, "7. Dúvidas comuns")
    ]);
    [
      [
        "Perdi minha chave privada.",
        "Gere outra e avise o organizador antes do sorteio. Depois do sorteio, a mensagem antiga não abre mais."
      ],
      [
        "Preciso usar sempre o mesmo celular?",
        "Para abrir o resultado, você precisa da sua chave privada, não do aparelho. Se ela estiver salva, qualquer celular serve."
      ],
      [
        "O organizador consegue ver?",
        "O site não mostra o resultado. O backup dele guarda a semente, então ele poderia refazer o sorteio se quisesse de propósito. O combinado do grupo é que ele não faz isso — e depois da troca todo mundo pode conferir pelo backup."
      ],
      [
        "Funciona sem internet?",
        "Sim, depois da primeira visita. Dá para instalar na tela inicial."
      ],
      [
        "Meu resultado não abre.",
        "Confira se colou o link inteiro e se a chave é a que você salvou."
      ]
    ].forEach(function (duvida, indiceDuvida) {
      var painelId = "duvida-" + indiceDuvida;
      var painel = criar("div", {
        classe: "acordeao-painel",
        id: painelId,
        hidden: true
      }, [paragrafo(duvida[1])]);
      var botaoDuvida = criar("button", {
        texto: duvida[0],
        tipo: "button",
        classe: "acordeao-botao",
        aria: { expanded: "false", controls: painelId },
        eventos: {
          click: function () {
            var aberto = botaoDuvida.getAttribute("aria-expanded") === "true";
            botaoDuvida.setAttribute("aria-expanded", aberto ? "false" : "true");
            painel.hidden = aberto;
          }
        }
      });
      duvidas.appendChild(
        criar("div", { classe: "acordeao" }, [botaoDuvida, painel])
      );
    });
    pagina.appendChild(duvidas);
    return pagina;
  }

  async function renderizar() {
    var rota = lerRota();
    configurarCabecalho(rota);
    conteudoApp.textContent = "";
    if (typeof window !== "undefined" && window.scrollTo) {
      window.scrollTo(0, 0);
    }
    try {
      var conteudo;
      if (rota.tipo === "sorteado") {
        conteudo = telaSorteado(rota.carga || "");
      } else if (rota.tipo === "sorteador") {
        conteudo = await telaSorteador(rota.aba);
      } else if (rota.tipo === "ano") {
        conteudo = await telaAno(rota.ano);
      } else if (rota.tipo === "metodo") {
        conteudo = telaMetodo();
      } else {
        conteudo = telaInicio();
      }
      conteudoApp.appendChild(conteudo);
    } catch (erro) {
      conteudoApp.appendChild(
        criar("section", { classe: "cartao" }, [
          titulo(1, "Não deu para abrir esta tela", "titulo-principal"),
          paragrafo(erro && erro.message ? erro.message : String(erro), "erro"),
          criar("p", {}, [
            criar("a", { texto: "Voltar ao início", atributos: { href: "#/" } })
          ])
        ])
      );
    }
  }

  function configurarAtualizacao() {
    var aviso = document.getElementById("aviso-atualizacao");
    var recarregar = document.getElementById("recarregar-atualizacao");
    if (!aviso || !recarregar) {
      return;
    }
    function mostrar() {
      aviso.hidden = false;
    }
    recarregar.addEventListener("click", function () {
      if (registroAtualizacao && registroAtualizacao.waiting) {
        recarregarAoAtivar = true;
        registroAtualizacao.waiting.postMessage({ tipo: "ATIVAR" });
      } else {
        window.location.reload();
      }
    });
    if ("serviceWorker" in navigator) {
      try {
        navigator.serviceWorker.addEventListener("controllerchange", function () {
          if (recarregarAoAtivar) {
            window.location.reload();
          }
        });
      } catch (erro) {
        return;
      }
      if (window.location.protocol === "file:") {
        return;
      }
      var tinhaControlador = !!navigator.serviceWorker.controller;
      try {
        navigator.serviceWorker
          .register("sw.js")
          .then(function (registro) {
            registroAtualizacao = registro;
            function observar(worker) {
              if (!worker) {
                return;
              }
              worker.addEventListener("statechange", function () {
                if (
                  worker.state === "installed" &&
                  tinhaControlador &&
                  navigator.serviceWorker.controller
                ) {
                  mostrar();
                }
              });
            }
            if (registro.waiting && tinhaControlador) {
              mostrar();
            }
            if (registro.installing) {
              observar(registro.installing);
            }
            registro.addEventListener("updatefound", function () {
              observar(registro.installing);
            });
          })
          .catch(function () {
            return;
          });
      } catch (erro) {
        return;
      }
    }
  }

  function iniciar() {
    conteudoApp = document.getElementById("app");
    urlDoAppEditado = Estado.urlAtual();
    configurarAtualizacao();
    window.addEventListener("hashchange", renderizar);
    renderizar();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", iniciar);
    } else {
      iniciar();
    }
  }

  return {
    iniciar: iniciar,
    lerRota: lerRota,
    renderizar: renderizar
  };
});
