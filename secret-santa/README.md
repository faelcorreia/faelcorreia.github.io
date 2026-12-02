# Relevador de Amigo Oculto

Aplicativo estático de amigo oculto em que ninguém vê o resultado antes da hora — nem quem organiza.
Tudo roda no navegador, sem servidor, sem banco de dados, sem dependências e sem etapa de build.

## Publicar

Copie o conteúdo desta pasta `site/` para uma pasta do seu repositório do GitHub Pages. O
`index.html` usa apenas caminhos relativos, então funciona tanto em `usuario.github.io/repositorio/`
quanto aberto direto do disco por `file://`.

Não é preciso instalar nada nem rodar comando de build. O site é composto por:

- `index.html`: a página.
- `css/estilo.css`: o visual.
- `js/criptografia.js`: as contas de chaves e de mensagens trancadas.
- `js/sorteio.js`: o sorteio, as regras e o texto da mensagem.
- `js/estado.js`: o que fica guardado no navegador e o backup.
- `js/tela.js`: as telas e a navegação.
- `manifest.webmanifest`: o manifesto do PWA.
- `sw.js`: o service worker que guarda o app para abrir sem internet.
- `icones/`: os ícones PNG.

## Como usar

Na primeira tela, escolha **Sou o sorteador** ou **Quero ver quem eu tirei**.

Quem organiza:

1. Em **Pessoas**, cadastra o nome de cada pessoa. Cada pessoa gera a própria chave no aparelho dela e
   manda só a chave pública. Cole a chave no campo da pessoa e confira a impressão digital.
2. Em **Anos**, crie o ano. Ele copia as pessoas e as chaves do grupo. Ajuste a regra se quiser.
3. No ano, complete as chaves que faltarem, escolha a regra e toque em **Sortear**.
4. Depois do sorteio, cada pessoa tem **Copiar mensagem** e **Copiar link**. O site não mostra quem
   tirou quem.
5. Em **Backup**, exporte o arquivo para trocar de aparelho ou guardar os anos.

Quem participa:

1. Abre o link que chegou no WhatsApp ou entra em **Quero ver quem eu tirei**.
2. Se ainda não tem chave, toca em **Gerar minha chave**, guarda a chave privada e manda só a pública
   para quem organiza.
3. Cola o código e a chave privada e toca em **Ver**.

## Regras do sorteio

- Ninguém tira a si mesmo.
- **ano-anterior**: não repete o par do ano anterior que foi sorteado.
- **todos**: não repete par de nenhum ano cadastrado.
- **nenhum**: só impede tirar a si mesmo.

O sorteio é feito a partir de uma semente de 32 bytes. A mesma semente e as mesmas pessoas produzem o
mesmo resultado, o que permite conferir depois. O mapa de quem tirou quem não é guardado.

## Criptografia

- Chaves X25519, geradas pelo WebCrypto do navegador.
- A mensagem é trancada com a chave pública da pessoa e só abre com a chave privada dela.
- Troca de chaves X25519, derivação HKDF-SHA256 e AES-256-GCM com tag de 128 bits.
- A carga (payload) é `ephemeral_public(32) || nonce(12) || ciphertext+tag`, em base32 maiúsculo sem
  `=`.
- O texto em claro é `VOCE TIROU: {nome}`.

O organizador recebe só chaves públicas. O backup guarda as sementes; por isso, quem tiver o arquivo
pode refazer o sorteio. Guarde o backup com cuidado.

## PWA e uso sem internet

O `sw.js` guarda os arquivos do app na primeira visita. Depois disso, o site abre sem internet. O
service worker só guarda arquivos fixos; pessoas, chaves, sementes e mensagens ficam no
`localStorage` e no endereço depois do `#`, e nunca são enviados para a rede.

Ao publicar uma mudança, troque o número no fim da linha `VERSAO` em `sw.js`. É assim que o
navegador percebe que existe uma versão nova e mostra o aviso para recarregar.

O registro do service worker é feito dentro de `try/catch`. Em `file://` e em janela privada, o app
continua funcionando mesmo quando o navegador não permite instalar o service worker.

## Backup

O arquivo de backup é um JSON com o grupo inteiro: nome, pessoas, chaves públicas, anos, sementes e
mensagens. Ele não inclui a chave privada pessoal guardada no navegador. A importação valida o
formato e só substitui os dados depois de uma confirmação.

## Testes

Na pasta da ferramenta:

    node --test tests/*.test.mjs
