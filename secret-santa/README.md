# Gerenciador de Amigo Oculto

Aplicativo estático de amigo oculto em que ninguém vê o resultado antes da hora, nem quem organiza.
Tudo roda no navegador, sem servidor, sem banco de dados, sem dependências e sem etapa de build.

## Publicar

Copie o conteúdo desta pasta `site/` para uma pasta do seu repositório do GitHub Pages. O
`index.html` usa apenas caminhos relativos, então funciona tanto em `usuario.github.io/repositorio/`
quanto aberto direto do disco por `file://`.

Não é preciso instalar nada nem rodar comando de build. O site é composto por:

- `index.html`: a página e o conteúdo do Método.
- `css/estilo.css`: o visual.
- `js/criptografia.js`: as contas de chaves e de mensagens trancadas.
- `js/sorteio.js`: o sorteio, as regras e a contagem de possibilidades. Não conhece chave nem mensagem.
- `js/transporte.js`: a entrega do resultado: tranca a mensagem de cada pessoa com a chave pública dela e monta o link e o texto. Refazer a chave de alguém muda só a mensagem dessa pessoa.
- `js/estado.js`: o grupo, as edições, o histórico manual e o backup.
- `js/tela.js`: as telas e a navegação.
- `manifest.webmanifest`: o manifesto do PWA.
- `sw.js`: o service worker que guarda o app para abrir sem internet.
- `icones/`: os ícones PNG.

## Como usar

Na primeira tela, escolha **Sou o sorteador** ou **Sou o sorteado**. O menu do topo muda com o
papel e o **Início** sempre leva de volta à escolha:

- sorteador: **Sorteio**, **Histórico**, **Backup** e **Grupos**;
- sorteado: **Gerar chave** e **Ver resultado**.

Quem organiza:

1. Em **Sorteio**, cadastre o nome de cada pessoa no cartão **Pessoas e chaves**. Cada pessoa gera a
   própria chave no aparelho dela e manda só a chave pública. Cole a chave na linha da pessoa e confira
   a impressão digital.
2. A virada atual já existe. A edição atual usa as pessoas e as chaves do grupo até o sorteio.
3. Na mesma tela, veja as chances e toque em **Sortear**.
   Quem ainda não mandou a chave não impede o sorteio: o site avisa quem falta e sorteia já.
4. Depois do sorteio, cada pessoa tem **Copiar mensagem** e **Copiar link**. O site não mostra quem
   tirou quem. Quem ficou sem chave aparece com um campo: cole a chave pública quando ela chegar e
   toque em **Gerar mensagem**. A mensagem sai igual à que sairia no sorteio, porque é feita com a mesma
   semente (aberta pela chave de proteção deste navegador). Só depois disso dá para copiar a
   mensagem dela.
5. Em **Histórico** ficam as edições já sorteadas e as passadas digitadas à mão.
6. Em **Backup**, exporte o arquivo para trocar de aparelho ou guardar as edições.

Quem participa:

1. Abre o link que chegou no WhatsApp ou entra em **Sou o sorteado**.
2. Se ainda não tem chave, toca em **Gerar minha chave**, guarda a chave privada e manda só a pública
   para quem organiza.
3. Cola o código e a chave privada e toca em **Ver**.

## Edições e viradas

A unidade do sorteio é a virada, no formato `2026-2027`. A virada atual é calculada pelo mês:

- de julho em diante: `ano-ano+1`;
- de janeiro a junho: `ano-1-ano`.

Existe uma edição por virada. A edição atual nasce pronta e acompanha o grupo até o sorteio. As
edições passadas ficam como história:

- edições sorteadas neste app, com mensagens e sementes;
- edições passadas digitadas à mão, só com os pares.

O histórico manual aceita `ANA tirou RAFA`, `ANA -> RAFA`, `ANA: RAFA`, `ANA,RAFA` ou `ANA RAFA`. Os
pares precisam formar uma volta completa e os nomes precisam existir no grupo.

## Grupos

Dá para ter vários grupos no mesmo navegador, cada um com as suas pessoas, chaves e edições. Em
**Grupos** você cria, renomeia, abre e exclui (a exclusão pede o nome do grupo). O grupo aberto
aparece na faixa GRUPO, no topo de todas as telas do sorteador, e dá para trocar por ali. Dados de
antes dos grupos viram um grupo só, sem perder nada. O backup guarda todos os grupos; um arquivo de
um grupo só entra como grupo novo.

## Regras do sorteio

- Ninguém tira a si mesmo.
- Não repete nenhum par da última edição cadastrada.
- O resultado forma um círculo único: A tira B, B tira C, e assim até o último tirar A.

O embaralhamento é aleatório e sem filtro. Ele só é validado depois, e sorteia de novo se não passar.

A tela da edição mostra as regras do tabuleiro e as chances: o número exato de sorteios completos e
quantas opções cada pessoa tem, contando só círculos únicos. A conta é exata até 16 pessoas; acima disso o app mostra “mais de 1
milhão”.

O sorteio é feito a partir de uma semente de 32 bytes. A mesma semente e o mesmo histórico produzem o
mesmo resultado, o que permite conferir depois. O mapa de quem tirou quem não é guardado.

## Criptografia

- Chaves X25519, geradas pelo WebCrypto do navegador.
- A mensagem é trancada com a chave pública da pessoa e só abre com a chave privada dela.
- Troca de chaves X25519, derivação HKDF-SHA256 e AES-256-GCM com tag de 128 bits.
- A carga (payload) é `ephemeral_public(32) || nonce(12) || ciphertext+tag`, em base32 maiúsculo sem
  `=`: sempre 156 bytes (250 caracteres).
- O texto em claro é `AMIGO OCULTO {virada}\nVOCE TIROU: {nome}`, com a virada dentro para um link de
  outro ano não passar pelo atual. Ele é preenchido com zeros até 96 bytes (o primeiro byte guarda o
  tamanho), para a carga não revelar o tamanho do nome. O nome tem no máximo 60 caracteres; texto maior
  que o bloco é recusado.
- HKDF usa `info = gerenciador-amigo-oculto-v2`. Cargas de formato antigo não abrem.

O organizador recebe só chaves públicas (que podem circular no grupo sem risco). Mas o aparelho dele
guarda a semente, e a semente refaz o sorteio inteiro: o sigilo contra o organizador é um combinado do
grupo, não garantia técnica. Quem tiver o backup também pode refazer o sorteio. Guarde o backup com
cuidado.

Navegadores: X25519 no WebCrypto exige Chrome 133+, Firefox 130+ ou Safari/iOS 17+, e `https`. A página
testa isso ao abrir e avisa; no iOS, o navegador interno do WhatsApp não compartilha o armazenamento do
Safari, então a chave privada precisa estar guardada fora do navegador.

## Endereço dos links

Os links usam o endereço da própria página. Para abrir pelo link, publique a página e use o endereço dela.

## Método

O **Método** abre numa janela por cima da tela atual. Fecha pelo X, pela tecla Esc ou clicando fora.
O foco fica preso na janela enquanto ela está aberta e volta para o botão que a abriu ao fechar.

## PWA e uso sem internet

O `sw.js` guarda os arquivos do app na primeira visita. Depois disso, o site abre sem internet. O
service worker só guarda arquivos fixos; pessoas, chaves, sementes e mensagens ficam no
`localStorage` e no endereço depois do `#`, e nunca são enviados para a rede.

Ao publicar uma mudança, troque o número no fim da linha `VERSAO` em `sw.js`. É assim que o
navegador percebe que existe uma versão nova e mostra o aviso para recarregar.

## Backup

O backup é um JSON com o grupo inteiro: pessoas, chaves públicas, edições, mensagens e sementes. Ele
não inclui a chave privada pessoal guardada no navegador. A importação valida o formato e só substitui
os dados depois de uma confirmação.

## Testes

Na pasta da ferramenta:

    node --test tests/*.test.mjs

## Chave de proteção do sorteador

No primeiro sorteio o site cria uma chave de proteção e a guarda só neste navegador (aba Backup mostra
apenas a impressão dela). A semente de cada sorteio é trancada com essa chave antes de gravar, então o
`localStorage` não mostra o resultado sem querer. As chaves públicas das pessoas e as mensagens trancadas
não mudam.

O aplicativo não tem tela para abrir o resultado de uma edição protegida; ele só usa a semente por dentro,
para não repetir a última edição no sorteio seguinte. A aba Backup baixa tudo em um arquivo só,
`secret-santa-backup.json` (estado dos grupos, sementes trancadas e a chave de proteção). Para auditar,
abra o arquivo fora do aplicativo: `node ferramentas/auditar-backup.mjs secret-santa-backup.json
[--mostrar]`. Quem tiver o arquivo consegue ver os pares, então guarde com cuidado.

### O que essa proteção é e o que não é

- **É** uma trava contra ver o resultado **sem querer**: abrir o armazenamento do navegador, o console ou
  o arquivo de relance não mostra quem tirou quem.
- **Não é** proteção contra alguém que queira de propósito. A chave fica no mesmo navegador e vai dentro do
  `secret-santa-backup.json`, então quem tiver acesso ao navegador ou ao arquivo consegue abrir os
  sorteios. A garantia contra o sorteador continua sendo o combinado do grupo e a conferência depois da
  troca.
- Perder a chave (limpar o navegador sem ter o backup) torna as edições protegidas ilegíveis para o app e
  para a auditoria. Baixe o backup depois de cada sorteio.
