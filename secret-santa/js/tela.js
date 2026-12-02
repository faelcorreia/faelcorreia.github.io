"use strict";

/*
 * Esta parte desenha as telas. Ela não faz conta de criptografia nem decide
 * regra de sorteio: só mostra as coisas e chama as outras partes.
 *
 * A navegação usa o pedaço depois do "#" no endereço. O Método é uma janela
 * por cima da tela atual, para não interromper o que a pessoa estava fazendo.
 */

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica(
      require("./criptografia.js"),
      require("./sorteio.js"),
      require("./transporte.js"),
      require("./estado.js")
    );
  } else {
    raiz.Tela = fabrica(
      raiz.Criptografia,
      raiz.Sorteio,
      raiz.Transporte,
      raiz.Estado
    );
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (
  Criptografia,
  Sorteio,
  Transporte,
  Estado
) {
  var estado = Estado.carregar();
  var conteudoApp = null;
  var avisoGlobal = "";
  var gravacaoFalhou = !Estado.armazenamentoFunciona();
  var rotaAtual = { tipo: "inicio" };
  var viradaManualEditando = "";
  var registroAtualizacao = null;
  var recarregarAoAtivar = false;
  var TEXTO_REGRAS_TABULEIRO =
    "Ninguém tira a si mesmo. Nenhum par se repete com a edição anterior. O resultado forma um círculo único. Cada pessoa tira exatamente uma pessoa e é tirada por exatamente uma.";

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

  // Caixa de confirmação própria, no lugar da caixa padrão do navegador.
  function confirmar(mensagem, opcoes) {
    opcoes = opcoes || {};
    return new Promise(function (resolver) {
      var quemAbriu = document.activeElement;
      var tituloId = "dialogo-titulo";
      var botaoNao = criar("button", {
        atributos: { type: "button" },
        classe: "botao secundario",
        texto: opcoes.cancelar || "Cancelar"
      });
      var botaoSim = criar("button", {
        atributos: { type: "button" },
        classe: "botao " + (opcoes.perigo ? "perigo" : "primario"),
        texto: opcoes.confirmar || "Confirmar"
      });
      // Com opcoes.campo, a caixa pede um texto e resolve com ele (ou null).
      var campo = opcoes.campo
        ? criar("input", {
            atributos: { type: "text", "aria-label": opcoes.campo, autocomplete: "off" },
            classe: "dialogo-campo"
          })
        : null;
      var caixa = criar(
        "div",
        {
          classe: "dialogo",
          atributos: { role: "alertdialog", tabindex: "-1" },
          aria: { modal: "true", labelledby: tituloId }
        },
        [
          criar("h2", { atributos: { id: tituloId }, texto: opcoes.titulo || "Confirmar" }),
          criar("p", { texto: mensagem }),
          campo,
          criar("div", { classe: "dialogo-acoes" }, [botaoNao, botaoSim])
        ]
      );
      var fundo = criar("div", { classe: "dialogo-fundo" }, [caixa]);

      function fechar(resposta) {
        document.removeEventListener("keydown", teclas, true);
        fundo.remove();
        if (quemAbriu && quemAbriu.focus) {
          quemAbriu.focus();
        }
        resolver(campo ? (resposta ? campo.value : null) : resposta);
      }

      function teclas(evento) {
        if (evento.key === "Escape") {
          evento.preventDefault();
          evento.stopPropagation();
          fechar(false);
        } else if (evento.key === "Enter" && campo && document.activeElement === campo) {
          evento.preventDefault();
          fechar(true);
        } else if (evento.key === "Tab") {
          evento.preventDefault();
          var ordem = campo ? [campo, botaoNao, botaoSim] : [botaoNao, botaoSim];
          var pos = ordem.indexOf(document.activeElement);
          ordem[(pos + (evento.shiftKey ? ordem.length - 1 : 1)) % ordem.length].focus();
        }
      }

      botaoNao.addEventListener("click", function () {
        fechar(false);
      });
      botaoSim.addEventListener("click", function () {
        fechar(true);
      });
      fundo.addEventListener("click", function (evento) {
        if (evento.target === fundo) {
          fechar(false);
        }
      });
      document.addEventListener("keydown", teclas, true);
      document.body.appendChild(fundo);
      (campo || (opcoes.perigo ? botaoNao : botaoSim)).focus();
    });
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

  function formatarNumero(valor) {
    return Number(valor).toLocaleString("pt-BR");
  }

  function formatarTamanho(bytes) {
    if (bytes < 1024) {
      return bytes + " B";
    }
    if (bytes < 1024 * 1024) {
      return Math.round(bytes / 1024) + " KB";
    }
    return (bytes / (1024 * 1024)).toFixed(1).replace(".", ",") + " MB";
  }

  function iconeArquivo() {
    var espaco = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(espaco, "svg");
    svg.setAttribute("class", "icone-arquivo");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var caminho = document.createElementNS(espaco, "path");
    caminho.setAttribute(
      "d",
      "M8 12.5l6.5-6.5a3 3 0 1 1 4.2 4.2l-8.5 8.5a5 5 0 1 1-7.1-7.1l7.5-7.5"
    );
    caminho.setAttribute("fill", "none");
    caminho.setAttribute("stroke", "currentColor");
    caminho.setAttribute("stroke-width", "2");
    caminho.setAttribute("stroke-linecap", "round");
    caminho.setAttribute("stroke-linejoin", "round");
    svg.appendChild(caminho);
    return svg;
  }

  // Caixa de texto só em maiúsculas: converte ao digitar, sem mexer nos acentos
  // e sem pular o cursor.
  function somenteMaiusculas(campo) {
    campo.classList.add("maiusculas");
    campo.setAttribute("autocapitalize", "characters");
    campo.addEventListener("input", function () {
      var maiusculo = campo.value.toLocaleUpperCase("pt-BR");
      if (maiusculo === campo.value) {
        return;
      }
      var ini = campo.selectionStart;
      var fim = campo.selectionEnd;
      campo.value = maiusculo;
      try {
        campo.setSelectionRange(ini, fim);
      } catch (erro) {
        /* tipos sem seleção */
      }
    });
    return campo;
  }

  // Enter numa caixa de uma linha aciona o primeiro botão do cartão dela.
  function enterEnvia(campo) {
    campo.addEventListener("keydown", function (evento) {
      if (evento.key !== "Enter" || evento.isComposing) {
        return;
      }
      evento.preventDefault();
      var cartao = campo.closest("section");
      var alvo = cartao && cartao.querySelector("button.botao");
      if (alvo) {
        alvo.click();
      }
    });
    return campo;
  }

  function urlParaLinks() {
    return Estado.urlAtual().replace(/#.*$/, "");
  }

  // Se não gravou, a faixa de aviso fica no topo de todas as telas até gravar.
  function salvar() {
    var gravou = Estado.salvar(estado);
    gravacaoFalhou = !gravou;
    return gravou;
  }

  function faixaDeAviso() {
    var avisos = [];
    if (gravacaoFalhou) {
      avisos.push(
        "ATENÇÃO: este navegador não está guardando o que você faz (aba anônima, armazenamento bloqueado ou cheio). Tudo some quando você fechar a página. Baixe o backup na aba Backup antes de sair."
      );
    }
    if (estado.dadosNaoAbriram) {
      avisos.push(
        estado.copiaGuardada
          ? "Os dados guardados neste navegador não abriram, então o app começou vazio. Uma cópia deles foi guardada e nada foi apagado. Se você tem um backup, importe na aba Backup."
          : "Os dados guardados neste navegador não abriram e não foi possível guardar uma cópia. Se você tem um backup, importe na aba Backup."
      );
    }
    if (avisos.length === 0) {
      return null;
    }
    return criar(
      "section",
      { classe: "cartao", atributos: { role: "alert" } },
      avisos.map(function (texto) {
        return paragrafo(texto, "aviso-perigo");
      })
    );
  }

  function irPara(destino) {
    if (window.location.hash === destino) {
      renderizar(false);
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
    if (partes[0] === "sorteado" || partes[0] === "ver") {
      return { tipo: "sorteado", carga: "" };
    }
    if (partes[0] === "gerar") {
      return { tipo: "gerar" };
    }
    if (partes[0] === "grupos") {
      return { tipo: "grupos" };
    }
    if (partes[0] === "sorteador") {
      if (partes[1] === "edicao" && partes[2]) {
        return { tipo: "edicao", virada: partes[2] };
      }
      if (partes[1] === "ano" && partes[2]) {
        var anoAntigo = Number(partes[2]);
        if (anoAntigo) {
          return { tipo: "edicao", virada: anoAntigo + "-" + (anoAntigo + 1) };
        }
      }
      if (partes[1] === "edicoes" || partes[1] === "anos") {
        return { tipo: "sorteador", aba: "edicoes" };
      }
      if (partes[1] === "backup") {
        return { tipo: "sorteador", aba: "backup" };
      }
      return { tipo: "sorteador", aba: "pessoas" };
    }
    return { tipo: "inicio" };
  }

  function configurarCabecalho(rota) {
    montarMenu(rota);
    rotaAtual = rota;
    montarBarraGrupo();
  }

  function montarMenu(rota) {
    var menu = document.getElementById("menu");
    if (!menu) {
      return;
    }
    var aba = rota.tipo === "sorteador" ? rota.aba : "";
    var itens = [
      ["#/", "Início", rota.tipo === "inicio"],
      ["#/gerar", "Gerar chave", rota.tipo === "gerar"],
      ["#/ver", "Ver resultado", rota.tipo === "sorteado"],
      ["#/grupos", "Grupos", rota.tipo === "grupos"],
      ["#/sorteador/pessoas", "Pessoas", aba === "pessoas"],
      ["#/sorteador/edicoes", "Edições", aba === "edicoes"],
      [
        "#/sorteador/edicao/" + Sorteio.viradaAtual(),
        "Sorteio",
        rota.tipo === "edicao"
      ],
      ["#/sorteador/backup", "Backup", aba === "backup"]
    ];
    menu.textContent = "";
    itens.forEach(function (item) {
      menu.appendChild(
        criar("a", {
          texto: item[1],
          atributos: { href: item[0] },
          aria: item[2] ? { current: "page" } : {}
        })
      );
    });
  }

  // Faixa fixa em toda tela de grupo: diz qual grupo está aberto e deixa trocar.
  function montarBarraGrupo() {
    var barra = document.getElementById("barra-grupo");
    if (!barra) {
      return;
    }
    var daGrupo =
      rotaAtual.tipo === "sorteador" ||
      rotaAtual.tipo === "edicao" ||
      rotaAtual.tipo === "grupos";
    barra.hidden = !daGrupo;
    barra.textContent = "";
    if (!daGrupo) {
      return;
    }
    var seletor = criar("select", {
      classe: "seletor",
      id: "grupo-ativo",
      atributos: { "aria-label": "Grupo aberto" }
    });
    Estado.listarGrupos(estado).forEach(function (grupo) {
      var item = criar("option", { texto: grupo.nome, valor: grupo.id });
      if (grupo.ativo) {
        item.selected = true;
      }
      seletor.appendChild(item);
    });
    seletor.addEventListener("change", function () {
      Estado.selecionarGrupo(estado, seletor.value);
      Estado.garantirEdicaoAtual(estado);
      salvar();
      irPara(
        rotaAtual.tipo === "edicao" ? "#/sorteador/edicoes" : window.location.hash
      );
    });
    barra.appendChild(criar("span", { classe: "barra-grupo-rotulo", texto: "GRUPO" }));
    barra.appendChild(seletor);
    barra.appendChild(
      criar("a", { texto: "Gerenciar", atributos: { href: "#/grupos" } })
    );
  }

  function telaGrupos() {
    var fragmento = document.createDocumentFragment();
    fragmento.appendChild(titulo(1, "Grupos", "titulo-principal"));
    fragmento.appendChild(
      paragrafo(
        "Cada grupo tem as suas pessoas, chaves e edições. O grupo aberto aparece na faixa GRUPO, no topo de todas as telas do sorteador.",
        "introducao"
      )
    );
    if (avisoGlobal) {
      fragmento.appendChild(
        criar("section", { classe: "cartao" }, [paragrafo(avisoGlobal, "destaque")])
      );
      avisoGlobal = "";
    }

    var statusNovo = status();
    var campoNovo = criar("input", {
      tipo: "text",
      id: "novo-grupo",
      placeholder: "NOME DO NOVO GRUPO",
      atributos: { autocomplete: "off", maxlength: "60" }
    });
    somenteMaiusculas(campoNovo);
    enterEnvia(campoNovo);
    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        titulo(2, "Novo grupo"),
        campo("novo-grupo", "NOME", campoNovo),
        botao(
          "Criar grupo",
          function () {
            try {
              Estado.criarGrupo(estado, campoNovo.value);
              salvar();
              irPara("#/sorteador/pessoas");
            } catch (erro) {
              mostrarErro(statusNovo, erro);
            }
          },
          "primario"
        ),
        statusNovo
      ])
    );

    Estado.listarGrupos(estado).forEach(function (grupo) {
      var statusGrupo = status();
      var campoNome = criar("input", {
        tipo: "text",
        id: "nome-" + grupo.id,
        valor: grupo.nome,
        atributos: { autocomplete: "off", maxlength: "60" }
      });
      somenteMaiusculas(campoNome);
      enterEnvia(campoNome);
      var topo = [criar("strong", { texto: grupo.nome })];
      if (grupo.ativo) {
        topo.push(criar("span", { classe: "selo recebida", texto: "aberto agora" }));
      }
      fragmento.appendChild(
        criar("section", { classe: "cartao" + (grupo.ativo ? " grupo-ativo" : "") }, [
          criar("div", { classe: "pessoa-topo" }, topo),
          paragrafo(
            grupo.pessoas +
              (grupo.pessoas === 1 ? " pessoa" : " pessoas") +
              " · " +
              grupo.sorteadas +
              (grupo.sorteadas === 1 ? " edição sorteada" : " edições sorteadas"),
            "dica"
          ),
          campo("nome-" + grupo.id, "NOME", campoNome),
          botao(
            "Salvar nome",
            function () {
              try {
                Estado.renomearGrupo(estado, grupo.id, campoNome.value);
                salvar();
                avisoGlobal = "Nome salvo.";
                irPara("#/grupos");
              } catch (erro) {
                mostrarErro(statusGrupo, erro);
              }
            },
            "secundario"
          ),
          botao(
            grupo.ativo ? "Ir para as pessoas" : "Abrir este grupo",
            function () {
              Estado.selecionarGrupo(estado, grupo.id);
              Estado.garantirEdicaoAtual(estado);
              salvar();
              irPara("#/sorteador/pessoas");
            },
            "primario"
          ),
          botao(
            "Excluir",
            async function () {
              var digitado = await confirmar(
                "Excluir o grupo " +
                  grupo.nome +
                  " apaga as pessoas, chaves e edições dele deste navegador. Digite o nome do grupo para confirmar.",
                {
                  titulo: "Excluir grupo?",
                  confirmar: "Excluir",
                  perigo: true,
                  campo: "Nome do grupo"
                }
              );
              if (digitado === null) {
                return;
              }
              if (Estado.normalizarNomeDeGrupo(digitado) !== grupo.nome) {
                definirStatus(statusGrupo, "O nome não confere. Nada foi excluído.", true);
                return;
              }
              try {
                var recomecou = Estado.excluirGrupo(estado, grupo.id);
                salvar();
                avisoGlobal = recomecou
                  ? "Grupo excluído. Não sobrou nenhum, então o app voltou ao começo, com um grupo vazio."
                  : "Grupo excluído.";
                irPara("#/grupos");
              } catch (erro) {
                mostrarErro(statusGrupo, erro);
              }
            },
            "perigo"
          ),
          statusGrupo
        ])
      );
    });
    return fragmento;
  }

  function temDados() {
    var amigo = estado.amigoOculto;
    return (
      amigo.pessoas.length > 0 ||
      Object.keys(amigo.historicoManual).length > 0 ||
      Object.keys(amigo.edicoes).some(function (virada) {
        return amigo.edicoes[virada].sorteadoEm;
      })
    );
  }

  function rotuloRegra(regra) {
    return regra === "todas"
      ? "todas as edições cadastradas"
      : "só a última edição cadastrada";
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

  function descreverContagem(resultado, participantes) {
    var totalPessoas = participantes.length;
    if (!resultado.exato) {
      return (
        "Com " +
        totalPessoas +
        " pessoas e essas regras: mais de 1 milhão de sorteios possíveis. Muitas opções por pessoa."
      );
    }
    if (resultado.total === 0) {
      return (
        "Com " +
        totalPessoas +
        " pessoas e essas regras: 0 sorteios possíveis. Ajuste a regra ou o histórico."
      );
    }
    var texto =
      "Com " +
      totalPessoas +
      " pessoas e essas regras: " +
      formatarNumero(resultado.total) +
      (resultado.total === 1 ? " sorteio possível." : " sorteios possíveis.");
    var opcoes = resultado.porPessoa || [];
    var menor = Math.min.apply(null, opcoes);
    var maior = Math.max.apply(null, opcoes);
    if (menor === maior) {
      texto +=
        " Cada pessoa tem " +
        menor +
        (menor === 1 ? " opção." : " opções.");
    } else {
      texto +=
        " Opções por pessoa: " +
        participantes
          .map(function (nome, indice) {
            return nome + " " + opcoes[indice];
          })
          .join(" · ") +
        ".";
    }
    return texto;
  }

  function telaInicio() {
    var pilha = criar("div", { classe: "pilha" });
    var virada = Sorteio.viradaAtual();
    var cartao = criar("section", { classe: "cartao inicio" }, [
      titulo(1, "Você é o sorteador ou o sorteado?", "titulo-principal"),
      paragrafo(
        "Uma virada de amigo oculto em que ninguém vê o resultado antes da hora.",
        "subtitulo"
      ),
      criar("div", { classe: "escolhas" }, [
        criar(
          "a",
          {
            classe: "escolha",
            atributos: { href: "#/sorteador/edicao/" + virada }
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
            atributos: { href: "#/gerar" }
          },
          [
            criar("span", { classe: "escolha-texto" }, [
              criar("strong", { texto: "Quero gerar a minha chave" }),
              criar("span", {
                texto: "Crio a chave pública para mandar ao sorteador."
              })
            ]),
            chevron()
          ]
        ),
        criar(
          "a",
          {
            classe: "escolha",
            atributos: { href: "#/ver" }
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
            atributos: { href: "#/sorteador/edicao/" + virada }
          })
        ])
      );
    }
    return pilha;
  }

  function telaSorteado(cargaInicial, modo) {
    var fragmento = document.createDocumentFragment();
    var guardada = Estado.carregarChaveParticular();
    var chaveAtual = guardada;
    var lembrar;

    var intro = paragrafo(
      modo === "gerar"
        ? "Gere a sua chave neste aparelho. Envie só a chave pública para quem organiza e guarde a privada."
        : "Cola a sua chave privada pra ver quem você tirou.",
      "introducao"
    );
    fragmento.appendChild(intro);

    var avisoSuporte = status();
    fragmento.appendChild(avisoSuporte);
    Criptografia.suportaX25519().then(function (ok) {
      if (!ok) {
        definirStatus(
          avisoSuporte,
          "Este navegador não tem a criptografia necessária (precisa de https e de um navegador recente: Chrome ou Firefox atualizado, ou iPhone com iOS 17 ou mais novo). Atualize ou abra em outro navegador.",
          true
        );
      }
    });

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
          texto: "Esta chave pode ser enviada no grupo sem risco: ela só tranca mensagens, não abre nada.",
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
          texto: "Guarde esta chave também fora do navegador (numa nota ou no gerenciador de senhas). Se perdê-la, não dá para abrir o resultado. \"Guardar neste navegador\" não é garantia: o Safari apaga depois de alguns dias sem uso, e o navegador interno do WhatsApp não enxerga o que o Safari guardou.",
          classe: "dica"
        }),
        botao("Copiar chave privada", function () {
          copiar(campoPrivado.value, statusCopiaPrivada);
        }, "secundario"),
        statusCopiaPrivada
      ])
    );
    var rotuloLembrar = criar("label", {
      classe: "caixa-marcar",
      atributos: { for: "lembrar" }
    }, [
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
      if (
        chaveAtual &&
        !(await confirmar(
          "Você já tem uma chave. Gerar outra invalida a chave que você já enviou ao organizador: o resultado trancado com a antiga não abre mais. Gerar uma nova mesmo assim?",
          { titulo: "Gerar outra chave?", confirmar: "Gerar nova", perigo: true }
        ))
      ) {
        return;
      }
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
          new Error("Não deu para gerar a chave neste navegador. Use Chrome ou Firefox atualizado, ou iPhone com iOS 17 ou mais novo.")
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
    var viradaResultado = paragrafo("", "rotulo");
    var nomeResultado = criar("p", { classe: "nome-tirado", texto: "" });
    var caixaResultado = criar("section", {
      classe: "cartao resultado-nome",
      hidden: true,
      aria: { live: "polite" }
    }, [
      viradaResultado,
      paragrafo("VOCÊ TIROU", "rotulo"),
      nomeResultado,
      botao("Abrir com outra chave", function () {
        mostrarFormulario();
      }, "secundario")
    ]);

    // O nome é a primeira coisa da página. O formulário só aparece quando
    // falta a chave (ou quando a pessoa pede para usar outra).
    function mostrarFormulario() {
      cartaoResultado.hidden = false;
      intro.hidden = false;
    }
    function mostrarNome(texto) {
      var lido = Transporte.lerTextoPlano(texto);
      viradaResultado.textContent = lido ? "AMIGO OCULTO " + lido.virada : "AMIGO OCULTO";
      nomeResultado.textContent = lido ? lido.nome : texto;
      caixaResultado.hidden = false;
      cartaoResultado.hidden = true;
      intro.hidden = true;
      if (typeof window !== "undefined") {
        window.scrollTo(0, 0);
      }
    }
    var botaoVer = botao("Ver", verResultado, "secundario");

    cartaoResultado.appendChild(titulo(2, "Ver quem eu tirei"));
    var campoDoCodigo = campo(
      "codigo",
      "CÓDIGO",
      campoCarga,
      "O link que chegou no WhatsApp traz este código depois do #."
    );
    var campoDaChave = campo(
      "chave-privada-recebida",
      "SUA CHAVE PRIVADA",
      campoChavePrivada
    );
    if (cargaInicial) {
      // O link já trouxe o código: a chave vem primeiro e o código fica recolhido.
      cartaoResultado.appendChild(campoDaChave);
      cartaoResultado.appendChild(
        criar("details", { classe: "detalhes" }, [
          criar("summary", { texto: "Código do link (já veio preenchido)" }),
          campoDoCodigo
        ])
      );
    } else {
      cartaoResultado.appendChild(campoDoCodigo);
      cartaoResultado.appendChild(campoDaChave);
    }
    cartaoResultado.appendChild(botaoVer);
    cartaoResultado.appendChild(statusVer);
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
      if (Criptografia.classificarChave(campoChavePrivada.value) === "publica") {
        definirStatus(
          statusVer,
          "Essa é a chave PÚBLICA, a que você mandou para o grupo. Para abrir, cole a chave PRIVADA, a longa (77 caracteres), que você salvou.",
          true
        );
        return;
      }
      definirStatus(statusVer, "Abrindo...", false);
      try {
        var texto = await Criptografia.decifrar(
          campoCarga.value,
          campoChavePrivada.value
        );
        mostrarNome(texto);
        definirStatus(statusVer, "", false);
      } catch (erro) {
        mostrarFormulario();
        if (erro && erro.codigo === "malformado") {
          definirStatus(statusVer, "O link ou o código está incompleto.", true);
        } else if (erro && erro.codigo === "sem-suporte") {
          definirStatus(
            statusVer,
            "Este navegador é antigo demais para abrir o resultado. Atualize o navegador (Chrome ou Firefox recente, ou iOS 17 ou mais novo); a sua chave não tem problema.",
            true
          );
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

    if (modo === "gerar") {
      fragmento.appendChild(cartaoChave);
      fragmento.appendChild(
        criar("p", {}, [
          criar("a", {
            texto: "Já recebi o link: ver quem eu tirei",
            atributos: { href: "#/ver" }
          })
        ])
      );
    } else {
      fragmento.appendChild(cartaoResultado);
      fragmento.appendChild(
        criar("p", {}, [
          criar("a", {
            texto: "Ainda não tenho chave: gerar a minha",
            atributos: { href: "#/gerar" }
          })
        ])
      );
    }
    fragmento.appendChild(
      paragrafo(
        "Quer entender o que acontece por dentro? Abra o Método no topo da página.",
        "dica"
      )
    );

    // Com a chave já guardada neste navegador, o nome abre sozinho: o formulário
    // nem aparece (só volta se a chave guardada não abrir esta mensagem).
    if (modo !== "gerar") {
      fragmento.insertBefore(caixaResultado, fragmento.firstChild);
      if (cargaInicial && guardada && guardada.privada) {
        cartaoResultado.hidden = true;
        intro.hidden = true;
        setTimeout(verResultado, 0);
      }
    }

    return fragmento;
  }

  async function telaSorteador(aba) {
    var fragmento = document.createDocumentFragment();
    if (aba === "edicoes") {
      fragmento.appendChild(telaEdicoes());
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
      valor: amigo.nome.toLocaleUpperCase("pt-BR"),
      atributos: { autocomplete: "off", maxlength: "60" }
    });
    somenteMaiusculas(campoNomeGrupo);
    campoNomeGrupo.addEventListener("keydown", function (evento) {
      if (evento.key === "Enter") {
        evento.preventDefault();
        campoNomeGrupo.blur();
      }
    });
    campoNomeGrupo.addEventListener("change", function () {
      try {
        Estado.renomearGrupo(estado, estado.ativo, campoNomeGrupo.value);
        campoNomeGrupo.value = amigo.nome;
        salvar();
        montarBarraGrupo();
        definirStatus(statusNomeGrupo, "Nome do grupo salvo.", false);
      } catch (erro) {
        campoNomeGrupo.value = amigo.nome;
        mostrarErro(statusNomeGrupo, erro);
      }
    });

    fragmento.appendChild(titulo(1, "Pessoas", "titulo-principal"));
    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        campo("nome-grupo", "NOME DO GRUPO", campoNomeGrupo),
        statusNomeGrupo,
        paragrafo(
          "As chaves cadastradas aqui são reaproveitadas nas próximas edições. Se alguém perder a chave e gerar outra, atualize aqui. As mensagens de edições já sorteadas continuam presas à chave antiga; isso não é problema, porque elas já foram abertas.",
          "dica"
        )
      ])
    );

    var campoNovaPessoa = criar("input", {
      tipo: "text",
      id: "nova-pessoa",
      atributos: { autocomplete: "off", maxlength: String(Sorteio.MAX_NOME) }
    });
    somenteMaiusculas(campoNovaPessoa);
    enterEnvia(campoNovaPessoa);
    var botaoAdicionar = botao(
      "Adicionar pessoa",
      function () {
        try {
          Estado.adicionarPessoa(estado, campoNovaPessoa.value);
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
        "A chave que vale é a que você colar aqui na linha da pessoa. Se alguém mandar uma chave no grupo dizendo ser de outra pessoa, não use: cada um manda a própria e você cola no lugar certo.",
        "dica"
      ),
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
        placeholder: "COLE AQUI A CHAVE PÚBLICA",
        atributos: { autocomplete: "off", spellcheck: "false" }
      });
      var selo = criar("span", {
        classe: "selo" + (info.recebida ? " recebida" : ""),
        texto: info.recebida ? "chave recebida" : "falta a chave"
      });
      var impressaoEl = paragrafo(
        info.impressao
          ? "Impressão digital: " + info.impressao
          : "Sem chave pública.",
        "impressao"
      );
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
        impressaoEl,
        statusLinha,
        botao(
          "Remover",
          async function () {
            if (
              !(await confirmar(
                "Remover " +
                  pessoa.nome +
                  " do grupo? As edições já sorteadas não mudam.",
                { titulo: "Remover pessoa?", confirmar: "Remover", perigo: true }
              ))
            ) {
              return;
            }
            Estado.removerPessoa(estado, pessoa.nome);
            salvar();
            irPara("#/sorteador/pessoas");
          },
          "perigo"
        )
      ]);

      var sequenciaChave = 0;
      async function atualizarLinhaChave() {
        var minha = sequenciaChave + 1;
        sequenciaChave = minha;
        if (!pessoa.chavePublica) {
          selo.textContent = "falta a chave";
          selo.className = "selo";
          impressaoEl.textContent = "Sem chave pública.";
          return;
        }
        var analise = Criptografia.analisarChavePublica(pessoa.chavePublica);
        if (!analise) {
          selo.textContent = "falta a chave";
          selo.className = "selo";
          impressaoEl.textContent = "Sem chave pública.";
          return;
        }
        var impressao = await Criptografia.impressaoDigital(analise.bruta);
        if (minha !== sequenciaChave) {
          return;
        }
        selo.textContent = "chave recebida";
        selo.className = "selo recebida";
        impressaoEl.textContent = "Impressão digital: " + impressao;
      }

      var temporizador = null;
      function processarChave() {
        if (temporizador) {
          clearTimeout(temporizador);
          temporizador = null;
        }
        try {
          Estado.atualizarChavePessoa(estado, pessoa.nome, campoChave.value);
          salvar();
          definirStatus(statusLinha, "", false);
          atualizarLinhaChave();
        } catch (erro) {
          mostrarErro(statusLinha, erro);
        }
      }
      campoChave.addEventListener("input", function () {
        if (temporizador) {
          clearTimeout(temporizador);
        }
        temporizador = setTimeout(processarChave, 450);
      });
      campoChave.addEventListener("change", processarChave);
      lista.appendChild(linha);
    });
    fragmento.appendChild(lista);
    return fragmento;
  }

  function telaEdicoes() {
    var amigo = estado.amigoOculto;
    var lista = Estado.listarEdicoes(estado);
    var fragmento = document.createDocumentFragment();
    var statusManual = status();

    fragmento.appendChild(titulo(1, "Edições", "titulo-principal"));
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
        titulo(2, "Edição atual"),
        criar(
          "a",
          {
            classe: "edicao-cartao",
            atributos: {
              href: "#/sorteador/edicao/" + lista.virada
            }
          },
          [
            criar("span", { classe: "edicao-cartao-texto" }, [
              criar("strong", { texto: "Virada " + lista.virada }),
              criar("span", {
                texto:
                  lista.atual.participantes.length +
                  " pessoas · " +
                  rotuloRegra(lista.atual.regra)
              }),
              criar("span", {
                texto: lista.atual.sorteadoEm
                  ? "sorteada em " + formatarData(lista.atual.sorteadoEm)
                  : "pronta para sortear",
                classe: "dica"
              })
            ]),
            chevron()
          ]
        ),
        paragrafo(
          "A edição atual já existe e acompanha as pessoas e as chaves do grupo até o sorteio.",
          "dica"
        )
      ])
    );

    if (lista.passadas.length > 0) {
      var passadas = criar("section", { classe: "cartao" }, [
        titulo(2, "Edições sorteadas")
      ]);
      var gradePassadas = criar("div", { classe: "lista-edicoes" });
      lista.passadas.forEach(function (edicao) {
        gradePassadas.appendChild(
          criar(
            "a",
            {
              classe: "edicao-cartao",
              atributos: {
                href: "#/sorteador/edicao/" + edicao.virada
              }
            },
            [
              criar("span", { classe: "edicao-cartao-texto" }, [
                criar("strong", { texto: "Virada " + edicao.virada }),
                criar("span", {
                  texto:
                    edicao.participantes.length +
                    " pessoas · " +
                    rotuloRegra(edicao.regra)
                }),
                criar("span", {
                  texto: "sorteada em " + formatarData(edicao.sorteadoEm),
                  classe: "dica"
                })
              ]),
              chevron()
            ]
          )
        );
      });
      passadas.appendChild(gradePassadas);
      fragmento.appendChild(passadas);
    }

    if (lista.manuais.length > 0) {
      var manuais = criar("section", { classe: "cartao" }, [
        titulo(2, "Histórico digitado à mão")
      ]);
      lista.manuais.forEach(function (manual) {
        manuais.appendChild(
          criar("div", { classe: "pessoa" }, [
            criar("div", { classe: "pessoa-topo" }, [
              criar("strong", { texto: "Virada " + manual.virada }),
              criar("span", {
                classe: "selo recebida",
                texto:
                  Object.keys(manual.pares).length +
                  " pares"
              })
            ]),
            criar("div", { classe: "acoes" }, [
              botao(
                "Editar",
                function () {
                  viradaManualEditando = manual.virada;
                  irPara("#/sorteador/edicoes");
                },
                "secundario"
              ),
              botao(
                "Excluir",
                async function () {
                  if (
                    !(await confirmar(
                      "Excluir a edição passada " + manual.virada + "?",
                      { titulo: "Excluir edição?", confirmar: "Excluir", perigo: true }
                    ))
                  ) {
                    return;
                  }
                  Estado.removerHistoricoManual(estado, manual.virada);
                  salvar();
                  avisoGlobal = "Edição passada excluída.";
                  irPara("#/sorteador/edicoes");
                },
                "perigo"
              )
            ])
          ])
        );
      });
      fragmento.appendChild(manuais);
    }

    var editando = viradaManualEditando
      ? amigo.historicoManual[viradaManualEditando]
      : null;
    var campoVirada = criar("input", {
      tipo: "text",
      id: "virada-manual",
      valor: viradaManualEditando,
      placeholder: "2025-2026",
      atributos: { autocomplete: "off" }
    });
    somenteMaiusculas(campoVirada);
    enterEnvia(campoVirada);
    var campoPares = criar("textarea", {
      classe: "chave",
      id: "pares-manuais",
      valor: editando ? Estado.formatarParesHistoricos(editando.pares) : "",
      placeholder: "PESSOA1 TIROU PESSOA2\nPESSOA2 TIROU PESSOA3",
      atributos: { rows: "8", spellcheck: "false" }
    });
    somenteMaiusculas(campoPares);
    var formulario = criar("section", { classe: "cartao" }, [
      titulo(2, editando ? "Editar edição passada" : "Adicionar edição passada"),
      campo(
        "virada-manual",
        "VIRADA",
        campoVirada,
        "Use o formato 2025-2026. A edição passada precisa ser antes da atual."
      ),
      campo(
        "pares-manuais",
        "PARES",
        campoPares,
        "Um par por linha. Aceita ANA tirou RAFA, ANA -> RAFA, ANA: RAFA, ANA,RAFA ou ANA RAFA."
      )
    ]);
    formulario.appendChild(
      botao(
        editando ? "Salvar alterações" : "Adicionar edição passada",
        function () {
          try {
            if (viradaManualEditando) {
              Estado.atualizarHistoricoManual(
                estado,
                viradaManualEditando,
                campoVirada.value,
                campoPares.value
              );
              avisoGlobal = "Edição passada atualizada.";
            } else {
              Estado.adicionarHistoricoManual(
                estado,
                campoVirada.value,
                campoPares.value
              );
              avisoGlobal = "Edição passada adicionada.";
            }
            salvar();
            viradaManualEditando = "";
            irPara("#/sorteador/edicoes");
          } catch (erro) {
            mostrarErro(statusManual, erro);
          }
        },
        "primario"
      )
    );
    if (editando) {
      formulario.appendChild(
        botao(
          "Cancelar edição",
          function () {
            viradaManualEditando = "";
            irPara("#/sorteador/edicoes");
          },
          "secundario"
        )
      );
    }
    formulario.appendChild(statusManual);
    fragmento.appendChild(formulario);
    return fragmento;
  }

  async function telaEdicao(virada) {
    var edicao = Estado.obterEdicao(estado, virada);
    var fragmento = document.createDocumentFragment();
    if (!edicao) {
      fragmento.appendChild(
        criar("section", { classe: "cartao" }, [
          titulo(1, "Edição não encontrada", "titulo-principal"),
          paragrafo("Essa virada não está cadastrada neste navegador.", "vazio"),
          criar("p", {}, [
            criar("a", {
              texto: "Voltar para Edições",
              atributos: { href: "#/sorteador/edicoes" }
            })
          ])
        ])
      );
      return fragmento;
    }

    fragmento.appendChild(
      titulo(1, "Virada " + edicao.virada, "titulo-principal")
    );
    if (edicao.sorteadoEm) {
      fragmento.appendChild(await telaEdicaoSorteada(edicao));
    } else {
      fragmento.appendChild(await telaEdicaoAberta(edicao));
    }
    return fragmento;
  }

  async function telaEdicaoAberta(edicao) {
    var fragmento = document.createDocumentFragment();
    var statusSortear = status();
    var statusChaves = await Estado.statusChavesDaEdicao(edicao);
    var mapaStatus = {};
    statusChaves.forEach(function (item) {
      mapaStatus[item.nome] = item;
    });
    var conferencia = Estado.podeSortear(edicao);
    var semChave = statusChaves
      .filter(function (item) {
        return !item.recebida;
      })
      .map(function (item) {
        return item.nome;
      });

    fragmento.appendChild(
      criar("section", { classe: "cartao regras-tabuleiro" }, [
        titulo(2, "Regras do tabuleiro"),
        paragrafo(TEXTO_REGRAS_TABULEIRO)
      ])
    );

    var secaoParticipantes = criar("section", { classe: "cartao" }, [
      titulo(2, "Participantes e chaves")
    ]);
    if (edicao.participantes.length === 0) {
      secaoParticipantes.appendChild(
        paragrafo(
          "Nenhuma pessoa ainda. Cadastre as pessoas e cole as chaves em Pessoas.",
          "vazio"
        )
      );
    } else {
      edicao.participantes.forEach(function (nome) {
        var info = mapaStatus[nome] || { recebida: false, impressao: "" };
        secaoParticipantes.appendChild(
          criar("div", { classe: "pessoa" }, [
            criar("div", { classe: "pessoa-topo" }, [
              criar("strong", { texto: nome }),
              criar("span", {
                classe: "selo" + (info.recebida ? " recebida" : ""),
                texto: info.recebida ? "chave recebida" : "falta a chave"
              })
            ]),
            paragrafo(
              info.impressao
                ? "Impressão digital: " + info.impressao
                : "Sem chave pública.",
              "impressao"
            )
          ])
        );
      });
    }
    secaoParticipantes.appendChild(
      criar("p", {}, [
        criar("a", {
          texto: "Editar pessoas e chaves",
          atributos: { href: "#/sorteador/pessoas" }
        })
      ])
    );
    if (!conferencia.ok) {
      secaoParticipantes.appendChild(
        paragrafo(conferencia.motivo, "aviso-perigo")
      );
    } else if (semChave.length > 0) {
      secaoParticipantes.appendChild(
        paragrafo(
          "Dá para sortear já: a chave não entra no sorteio. A mensagem de quem ainda não mandou a chave (" +
            semChave.join(", ") +
            ") sai depois, assim que você colar a chave aqui na edição sorteada.",
          "dica"
        )
      );
    }
    fragmento.appendChild(secaoParticipantes);

    var contagemEl = criar("p", {
      classe: "contagem",
      texto: "Calculando...",
      aria: { live: "polite" }
    });
    var botaoSortear = botao("Sortear", sortear, "primario");
    botaoSortear.disabled = !conferencia.ok;

    var sequenciaContagem = 0;
    async function atualizarContagem() {
      var minha = sequenciaContagem + 1;
      sequenciaContagem = minha;
      var contagem = await Estado.contagemDaEdicao(estado, edicao);
      if (minha !== sequenciaContagem) {
        return;
      }
      contagemEl.textContent = descreverContagem(
        contagem,
        edicao.participantes
      );
      botaoSortear.disabled =
        !conferencia.ok ||
        (contagem.exato && contagem.total === 0);
    }

    async function sortear() {
      var novaConferencia = Estado.podeSortear(edicao);
      if (!novaConferencia.ok) {
        definirStatus(statusSortear, novaConferencia.motivo, true);
        return;
      }
      var contagem = await Estado.contagemDaEdicao(estado, edicao);
      if (contagem.exato && contagem.total === 0) {
        definirStatus(
          statusSortear,
          "Não existe sorteio válido com essas regras.",
          true
        );
        return;
      }
      if (
        !(await confirmar(
          "Sortear a virada " +
            edicao.virada +
            " agora? Depois de sortear, o resultado não muda." +
            (semChave.length > 0
              ? " Sem chave ainda: " +
                semChave.join(", ") +
                ". A mensagem dessas pessoas sai depois, quando a chave chegar."
              : ""),
          { titulo: "Sortear agora?", confirmar: "Sortear" }
        ))
      ) {
        return;
      }
      botaoSortear.disabled = true;
      definirStatus(statusSortear, "Sorteando...", false);
      try {
        var mapas = await Estado.mapasHistoricos(estado, edicao.virada);
        var semente = Criptografia.sementeAleatoria();
        var resultado = await Sorteio.sortear({
          semente: semente,
          participantes: edicao.participantes,
          regra: "ultima",
          virada: edicao.virada,
          mapasAnteriores: mapas
        });
        // O sorteio já está feito e não sabe de chave. A entrega é à parte:
        // tranca a mensagem de quem já mandou a chave.
        var entrega = await Transporte.cifrarMensagens({
          participantes: edicao.participantes,
          chaves: edicao.chaves,
          mapa: resultado.mapa,
          semente: semente,
          virada: edicao.virada
        });
        // A semente nunca fica em claro no navegador: é trancada com a chave de
        // proteção do sorteador antes de gravar. Confere que abre antes de seguir.
        var chaveSorteador = Estado.garantirChaveSorteador();
        var sementeTrancada = await Criptografia.trancarComChave(
          semente,
          chaveSorteador
        );
        if (
          (await Criptografia.abrirComChave(sementeTrancada, chaveSorteador)) !==
          semente
        ) {
          throw new Error("A semente trancada não passou na conferência.");
        }
        Estado.registrarSorteioDaEdicao(edicao, {
          semente: semente,
          sementeTrancada: sementeTrancada,
          cargas: entrega.cargas,
          historicoUsado: Estado.historicoUsadoParaRegra("ultima", mapas)
        });
        salvar();
        renderizar(true);
      } catch (erro) {
        mostrarErro(statusSortear, erro);
        botaoSortear.disabled = false;
      }
    }

    var cartaoRegra = criar("section", { classe: "cartao" }, [
      titulo(2, "Chances"),
      paragrafo(
        "Não repete nenhum par da última edição cadastrada e fecha um círculo único.",
        "dica"
      ),
      contagemEl,
      botaoSortear,
      statusSortear
    ]);
    fragmento.appendChild(cartaoRegra);
    await atualizarContagem();
    return fragmento;
  }

  // Pessoa que não tinha mandado a chave até o sorteio: cola a chave aqui e a
  // mensagem é feita na hora, com a semente do sorteio. A chave também vai para
  // o cadastro do grupo, para as próximas edições.
  function blocoChaveTardia(edicao, nome) {
    var statusChave = status("chave-tardia");
    var pessoaGrupo = estado.amigoOculto.pessoas.find(function (item) {
      return item.nome === nome;
    });
    var campoChave = criar("textarea", {
      classe: "chave",
      id: "chave-tardia-" + nome.replace(/\s+/g, "-").toLowerCase(),
      valor: (pessoaGrupo && pessoaGrupo.chavePublica) || "",
      placeholder: "Cole aqui a chave pública de " + nome,
      atributos: { rows: "2", spellcheck: "false" }
    });
    return criar("div", { classe: "pessoa" }, [
      criar("div", { classe: "pessoa-topo" }, [
        criar("strong", { texto: nome }),
        criar("span", { classe: "selo", texto: "falta a chave" })
      ]),
      paragrafo(
        "Ainda sem mensagem: a chave pública não tinha chegado no sorteio. Cole a chave e a mensagem sai agora.",
        "dica"
      ),
      campoChave,
      criar("div", { classe: "acoes" }, [
        botao(
          "Gerar mensagem",
          async function () {
            try {
              definirStatus(statusChave, "Gerando a mensagem...", false);
              await Estado.gerarMensagem(estado, edicao, nome, campoChave.value);
              if (pessoaGrupo && !pessoaGrupo.chavePublica) {
                Estado.atualizarChavePessoa(estado, nome, campoChave.value);
              }
              salvar();
              renderizar(true);
            } catch (erro) {
              mostrarErro(statusChave, erro);
            }
          },
          "primario"
        )
      ]),
      statusChave
    ]);
  }

  // Pessoa que perdeu a chave privada: manda outra chave pública e só a
  // mensagem dela é refeita. O sorteio e as mensagens das outras pessoas não
  // mudam. O link antigo dela deixa de ser o que vale.
  function blocoTrocarChave(edicao, nome) {
    var statusTroca = status("troca-chave");
    var campoChave = criar("textarea", {
      classe: "chave",
      id: "troca-chave-" + nome.replace(/\s+/g, "-").toLowerCase(),
      placeholder: "Cole aqui a NOVA chave pública de " + nome,
      atributos: { rows: "2", spellcheck: "false" }
    });
    return criar("details", { classe: "detalhes" }, [
      criar("summary", { texto: "Perdeu a chave privada? Refazer a mensagem" }),
      paragrafo(
        "Cole a nova chave pública. O sorteio não muda: só a mensagem de " +
          nome +
          " é refeita. Envie o link novo; o antigo não abre com a chave nova.",
        "dica"
      ),
      campoChave,
      criar("div", { classe: "acoes" }, [
        botao(
          "Refazer mensagem",
          async function () {
            try {
              if (
                !(await confirmar(
                  "Refazer a mensagem de " + nome + " com a chave nova?",
                  { titulo: "Refazer mensagem?", confirmar: "Refazer" }
                ))
              ) {
                return;
              }
              definirStatus(statusTroca, "Refazendo a mensagem...", false);
              await Estado.gerarMensagem(estado, edicao, nome, campoChave.value);
              try {
                Estado.atualizarChavePessoa(estado, nome, campoChave.value);
              } catch (erro) {
                // O cadastro do grupo é só para as próximas edições.
              }
              salvar();
              renderizar(true);
            } catch (erro) {
              mostrarErro(statusTroca, erro);
            }
          },
          "secundario"
        )
      ]),
      statusTroca
    ]);
  }

  async function telaEdicaoSorteada(edicao) {
    var fragmento = document.createDocumentFragment();
    var statusRevelar = status();
    var caixaRevelada = criar("div", {
      classe: "resultado-revelado",
      hidden: true
    });
    var statusChaves = await Estado.statusChavesDaEdicao(edicao);
    var mapaStatus = {};
    statusChaves.forEach(function (item) {
      mapaStatus[item.nome] = item;
    });

    fragmento.appendChild(
      criar("section", { classe: "cartao regras-tabuleiro" }, [
        titulo(2, "Regras do tabuleiro"),
        paragrafo(TEXTO_REGRAS_TABULEIRO)
      ])
    );
    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        paragrafo(
          "Esta edição já foi sorteada e o resultado não muda. Só a mensagem de cada pessoa pode ser refeita, se ela trocar de chave.",
          "destaque"
        ),
        paragrafo(
          "Regra: " +
            rotuloRegra(edicao.regra) +
            " · " +
            formatarData(edicao.sorteadoEm),
          "dica"
        )
      ])
    );

    var lista = criar("section", { classe: "cartao" }, [
      titulo(2, "Mensagens prontas"),
      paragrafo(
        "Cada pessoa tem uma mensagem e um link. O site não mostra quem tirou quem.",
        "dica"
      )
    ]);
    edicao.participantes.forEach(function (nome) {
      var info = mapaStatus[nome] || { recebida: false, impressao: "" };
      var statusCopia = status("copia");
      var carga = edicao.payloads[nome] || "";
      if (!carga) {
        lista.appendChild(blocoChaveTardia(edicao, nome));
        return;
      }
      lista.appendChild(
        criar("div", { classe: "pessoa" }, [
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
                  Transporte.montarMensagem({
                    virada: edicao.virada,
                    paragrafo: Transporte.PARAGRAFO_PADRAO,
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
                copiar(Transporte.montarLink(urlParaLinks(), carga), statusCopia);
              },
              "secundario"
            )
          ]),
          statusCopia,
          blocoTrocarChave(edicao, nome),
          criar("details", { classe: "detalhes" }, [
            criar("summary", { texto: "Código da mensagem" }),
            criar("textarea", {
              classe: "chave",
              valor: carga,
              atributos: { readonly: "readonly", spellcheck: "false", rows: "4" }
            })
          ])
        ])
      );
    });
    fragmento.appendChild(lista);

    var campoConfirmar = criar("input", {
      tipo: "text",
      id: "confirmar-revelar",
      placeholder: "DIGITE A VIRADA PARA CONFIRMAR",
      atributos: { autocomplete: "off" }
    });
    somenteMaiusculas(campoConfirmar);
    enterEnvia(campoConfirmar);
    var zonaAberta = criar("section", { classe: "cartao zona-perigo" }, [
      titulo(2, "Conferência"),
      paragrafo(
        "Revelar mostra quem tirou quem e estraga a brincadeira. Use só depois da troca.",
        "aviso-perigo"
      ),
      campo(
        "confirmar-revelar",
        "DIGITE A VIRADA PARA REVELAR",
        campoConfirmar
      ),
      botao(
        "Revelar resultado",
        async function () {
          if (campoConfirmar.value.trim() !== edicao.virada) {
            definirStatus(statusRevelar, "Digite a virada para confirmar.", true);
            return;
          }
          try {
            var mapa = await Estado.derivarMapaDaEdicao(estado, edicao);
            caixaRevelada.textContent = "";
            edicao.participantes.forEach(function (nome) {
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
      ),
      statusRevelar,
      caixaRevelada
    ]);
    var zona = edicao.sementeTrancada
      ? criar("section", { classe: "cartao" }, [
          titulo(2, "Conferência"),
          paragrafo(
            "Esta edição está protegida: o aplicativo não mostra quem tirou quem. Para conferir, baixe o backup na aba Backup e abra fora do aplicativo com ferramentas/auditar-backup.mjs.",
            "dica"
          )
        ])
      : zonaAberta;
    fragmento.appendChild(zona);
    return fragmento;
  }

  // Mostra se a chave de proteção do sorteador existe. Nunca mostra a chave.
  function cartaoChaveSorteador() {
    var statusChave = status();
    var linhaEstado = paragrafo("", "dica");
    var botaoGerar = botao("Gerar chave de proteção", async function () {
      try {
        Estado.garantirChaveSorteador();
        await atualizar();
        definirStatus(statusChave, "Chave de proteção criada neste navegador.", false);
      } catch (erro) {
        mostrarErro(statusChave, erro);
      }
    }, "secundario");
    async function atualizar() {
      var chave = Estado.carregarChaveSorteador();
      if (chave) {
        linhaEstado.textContent =
          "Chave ativa neste navegador. Impressão: " +
          (await Criptografia.impressaoChaveSorteador(chave)) +
          ".";
        botaoGerar.hidden = true;
      } else {
        linhaEstado.textContent =
          "Ainda não há chave. Ela é criada sozinha no primeiro sorteio, ou você pode criar agora.";
        botaoGerar.hidden = false;
      }
    }
    atualizar();
    return criar("section", { classe: "cartao" }, [
      titulo(2, "Chave de proteção do sorteador"),
      paragrafo(
        "Ela tranca o resultado dos sorteios neste navegador, só para ninguém ver sem querer. Não é proteção contra quem quiser de propósito: a chave fica neste navegador e vai dentro do backup. O aplicativo não tem tela para abrir o resultado de uma edição protegida; para conferir, use o backup fora do aplicativo. Baixe o backup depois de cada sorteio: sem a chave, a edição protegida não abre mais.",
        "dica"
      ),
      linhaEstado,
      botaoGerar,
      statusChave
    ]);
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
        titulo(2, "Guardar uma cópia de tudo"),
        paragrafo(Estado.AVISO_BACKUP, "aviso-perigo"),
        botao(
          "Baixar secret-santa-backup.json",
          function () {
            baixarArquivo(
              "secret-santa-backup.json",
              Estado.exportarBackupCompleto(estado, Estado.carregarChaveSorteador())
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
          "O backup inclui a chave de proteção do sorteador, mas não a chave privada pessoal guardada neste navegador.",
          "dica"
        )
      ])
    );
    fragmento.appendChild(cartaoChaveSorteador());

    var campoArquivo = criar("input", {
      tipo: "file",
      id: "arquivo-backup",
      classe: "arquivo-oculto",
      atributos: { accept: "application/json,.json" }
    });
    var rotuloArquivo = criar(
      "label",
      {
        classe: "botao secundario botao-arquivo",
        atributos: { for: "arquivo-backup" }
      },
      [iconeArquivo(), criar("span", { texto: "Escolher arquivo" })]
    );
    var seletor = criar("div", { classe: "arquivo-seletor" }, [
      campoArquivo,
      rotuloArquivo
    ]);
    var arquivoSelecionado = null;
    var chip = criar("div", { classe: "arquivo-chip", hidden: true }, [
      criar("span", { classe: "arquivo-nome", texto: "" }),
      criar("button", {
        tipo: "button",
        classe: "link-trocar",
        texto: "Trocar",
        eventos: {
          click: function () {
            campoArquivo.click();
          }
        }
      })
    ]);
    var botaoRestaurar = botao("Restaurar este backup", restaurar, "primario");
    botaoRestaurar.disabled = true;
    botaoRestaurar.setAttribute("aria-disabled", "true");

    function mostrarArquivo(arquivo) {
      arquivoSelecionado = arquivo || null;
      var nome = chip.querySelector(".arquivo-nome");
      if (!arquivoSelecionado) {
        chip.hidden = true;
        nome.textContent = "";
        botaoRestaurar.disabled = true;
        botaoRestaurar.setAttribute("aria-disabled", "true");
        return;
      }
      nome.textContent =
        arquivoSelecionado.name +
        " · " +
        formatarTamanho(arquivoSelecionado.size);
      chip.hidden = false;
      botaoRestaurar.disabled = false;
      botaoRestaurar.setAttribute("aria-disabled", "false");
    }

    campoArquivo.addEventListener("change", function () {
      mostrarArquivo(campoArquivo.files && campoArquivo.files[0]);
    });

    function restaurar() {
      if (!arquivoSelecionado) {
        return;
      }
      definirStatus(statusImportar, "Lendo o arquivo...", false);
      var leitor = new FileReader();
      leitor.onload = async function () {
        try {
          var textoLido = String(leitor.result || "");
          var completo = Estado.lerBackupCompleto(textoLido);
          var lido = Estado.importarBackup(
            completo ? completo.textoEstado : textoLido,
            undefined,
            estado
          );
          var importado = lido.estado;
          if (
            !(await confirmar(
              lido.modo === "adicionar"
                ? "Adicionar o grupo do arquivo aos grupos que você já tem? Nada é trocado."
                : "Substituir TODOS os grupos atuais pelos do backup? As pessoas e as edições de agora serão trocadas.",
              lido.modo === "adicionar"
                ? { titulo: "Importar backup?", confirmar: "Adicionar" }
                : { titulo: "Importar backup?", confirmar: "Substituir", perigo: true }
            ))
          ) {
            definirStatus(statusImportar, "", false);
            return;
          }
          if (completo && completo.chaveSorteador) {
            if (!Estado.salvarChaveSorteador(completo.chaveSorteador)) {
              throw new Error("Não deu para guardar a chave de proteção do backup.");
            }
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
      leitor.readAsText(arquivoSelecionado);
    }

    fragmento.appendChild(
      criar("section", { classe: "cartao" }, [
        titulo(2, "Restaurar um backup"),
        paragrafo(
          "O arquivo é validado antes de substituir qualquer coisa. Nada é trocado sem a sua confirmação.",
          "dica"
        ),
        criar("div", { classe: "campo" }, [
          criar("p", { classe: "rotulo", texto: "ARQUIVO DE BACKUP" }),
          seletor,
          chip,
          botaoRestaurar,
          statusImportar
        ])
      ])
    );
    return fragmento;
  }

  async function renderizar(rolarParaTopo) {
    var rota = lerRota();
    configurarCabecalho(rota);
    var posicaoAnterior =
      typeof window !== "undefined" && window.scrollY ? window.scrollY : 0;
    conteudoApp.textContent = "";
    var faixa = faixaDeAviso();
    if (faixa) {
      conteudoApp.appendChild(faixa);
    }
    try {
      var conteudo;
      if (rota.tipo === "sorteado") {
        conteudo = telaSorteado(rota.carga || "", "ver");
      } else if (rota.tipo === "grupos") {
        conteudo = telaGrupos();
      } else if (rota.tipo === "gerar") {
        conteudo = telaSorteado("", "gerar");
      } else if (rota.tipo === "sorteador") {
        conteudo = await telaSorteador(rota.aba);
      } else if (rota.tipo === "edicao") {
        conteudo = await telaEdicao(rota.virada);
      } else {
        conteudo = telaInicio();
      }
      conteudoApp.appendChild(conteudo);
      if (rolarParaTopo) {
        window.scrollTo(0, 0);
      } else {
        window.scrollTo(0, posicaoAnterior);
      }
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

  function configurarMetodo() {
    var fundo = document.getElementById("metodo-fundo");
    var metodo = document.getElementById("metodo");
    var abrir = document.getElementById("abrir-metodo");
    var fechar = document.getElementById("fechar-metodo");
    if (!fundo || !metodo || !abrir || !fechar) {
      return;
    }
    var quemAbriu = null;

    function focaveis() {
      return Array.prototype.slice.call(
        metodo.querySelectorAll(
          "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"
        )
      );
    }

    function abrirMetodo() {
      if (!fundo.hidden) {
        return;
      }
      quemAbriu = document.activeElement;
      fundo.hidden = false;
      document.body.style.overflow = "hidden";
      fechar.focus();
    }

    function fecharMetodo() {
      if (fundo.hidden) {
        return;
      }
      fundo.hidden = true;
      document.body.style.overflow = "";
      if (quemAbriu && quemAbriu.focus) {
        quemAbriu.focus();
      }
    }

    var botaoExplicacao = document.getElementById("copiar-explicacao");
    var textoExplicacao = document.getElementById("mensagem-explicacao");
    var statusExplicacao = document.getElementById("status-explicacao");
    var linkExplicacao = document.getElementById("mensagem-link");
    if (linkExplicacao) {
      // O link já leva para a tela de gerar a chave; o que se vê é o que se copia.
      linkExplicacao.textContent = urlParaLinks() + "#/gerar";
    }
    if (botaoExplicacao && textoExplicacao && statusExplicacao) {
      botaoExplicacao.addEventListener("click", function () {
        copiar(textoExplicacao.textContent, statusExplicacao);
      });
    }

    abrir.addEventListener("click", abrirMetodo);
    fechar.addEventListener("click", fecharMetodo);
    fundo.addEventListener("click", function (evento) {
      if (evento.target === fundo) {
        fecharMetodo();
      }
    });
    document.addEventListener("keydown", function (evento) {
      if (fundo.hidden) {
        return;
      }
      if (evento.key === "Escape") {
        evento.preventDefault();
        fecharMetodo();
        return;
      }
      if (evento.key !== "Tab") {
        return;
      }
      var lista = focaveis();
      if (lista.length === 0) {
        return;
      }
      var primeiro = lista[0];
      var ultimo = lista[lista.length - 1];
      if (evento.shiftKey && document.activeElement === primeiro) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault();
        primeiro.focus();
      }
    });

    metodo.querySelectorAll("[data-alvo]").forEach(function (item) {
      item.addEventListener("click", function () {
        var alvo = document.getElementById(item.getAttribute("data-alvo"));
        if (alvo) {
          alvo.scrollIntoView();
        }
      });
    });
    metodo.querySelectorAll(".acordeao-botao").forEach(function (item) {
      item.addEventListener("click", function () {
        var aberto = item.getAttribute("aria-expanded") === "true";
        item.setAttribute("aria-expanded", aberto ? "false" : "true");
        var painel = document.getElementById(item.getAttribute("aria-controls"));
        if (painel) {
          painel.hidden = aberto;
        }
      });
    });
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
    configurarMetodo();
    configurarAtualizacao();
    window.addEventListener("hashchange", function () {
      renderizar(true);
    });
    renderizar(true);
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
