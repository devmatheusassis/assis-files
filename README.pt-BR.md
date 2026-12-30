<p align="center"><img src="assis_files/logo.png" alt="Assis Files" width="260"></p>

<p align="center">Gerenciador de arquivos e editor para o Home Assistant, com backup, histórico e Git.<br>Em português e inglês, para o celular e para o computador.</p>

<p align="center"><img src="docs/imagens/pc-lista.jpg" width="72%" alt="Lista de arquivos no computador"> <img src="docs/imagens/cel-lista.jpg" width="22%" alt="Lista de arquivos no celular"></p>

[English](README.md) · **Português**

## O que ele faz
- **Organiza:** árvore de pastas, barra de endereço, criar, renomear, copiar, mover, duplicar, compactar e extrair.
- **Edita:** cores por linguagem, várias abas, localizar e substituir, e sugestões com as entidades da sua casa.
- **Protege:** guarda a versão anterior antes de salvar, aponta erros de YAML, JSON e Python e avisa se outra pessoa mudou o arquivo.
- **Evita acidentes:** de fábrica, só a pasta de configuração fica acessível, e o que o Home Assistant precisa não pode ser excluído.
- **Avisa** quando o arquivo pede cuidado: senhas, chaves, bancos de dados e dados internos do Home Assistant.
- **Volta no tempo:** compara e restaura versões de cada arquivo, com Git para a pasta inteira.
- **Recupera:** o que você exclui vai para a lixeira.
- **Transfere:** envia arquivos de qualquer tamanho, arrastando ou pelo celular, e baixa pastas em `.zip`.
- **Procura** pelo nome ou pelo texto dentro dos arquivos.
- **Google Drive:** envia e traz arquivos, se a integração já estiver no seu Home Assistant.

## Instalar
Clique no botão, confirme a adição do repositório no seu Home Assistant e toque em **Instalar**:

[![Abrir o Assis Files no meu Home Assistant](https://my.home-assistant.io/badges/supervisor_app.svg)](https://my.home-assistant.io/redirect/supervisor_app/?app=af5f4f21_assis_files&repository_url=https%3A%2F%2Fgithub.com%2Fdevmatheusassis%2Fassis-files)

Depois inicie o app e abra. Ele vem em **inglês**: para mudar, vá em **Settings → Language → Português (Brasil)**. Na primeira vez, ele oferece aparecer na **barra lateral** do Home Assistant.

<details>
<summary>O botão não abriu? Instale manualmente</summary>

1. Abra **Ajustes → Apps → Loja de apps** (em versões antigas, **Add-ons**).
2. No menu **⋮ → Repositórios**, adicione `https://github.com/devmatheusassis/assis-files`.
3. Procure por **Assis Files** e instale.

Ou use este botão, que só adiciona o repositório:

[![Adicionar o repositório ao meu Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fdevmatheusassis%2Fassis-files)
</details>

Precisa do Home Assistant OS, em computador amd64 ou aarch64.

## Telas

| | |
|---|---|
| ![Editor com sugestões](docs/imagens/pc-editor.jpg) | ![Comparar mudanças](docs/imagens/pc-comparar.jpg) |
| Editor com sugestões de entidades | O que mudou, lado a lado |
| ![Erro de YAML](docs/imagens/pc-erro.jpg) | ![Controle de versão](docs/imagens/pc-git.jpg) |
| Aviso de erro antes de salvar | Controle de versão com Git |

<p align="center"><img src="docs/imagens/cel-inicio.jpg" width="24%" alt="Início no celular"> <img src="docs/imagens/cel-arvore.jpg" width="24%" alt="Árvore de pastas no celular"> <img src="docs/imagens/cel-editor.jpg" width="24%" alt="Editor no celular"> <img src="docs/imagens/cel-selecao.jpg" width="24%" alt="Seleção no celular"></p>

As imagens são de uma casa fictícia, criada para os testes.

## Mais
- [Como usar](assis_files/DOCS.pt-BR.md)
- [Segurança e privacidade](docs/SECURITY.pt-BR.md)
- [Como contribuir](docs/CONTRIBUTING.pt-BR.md)
- [Relatar um problema](https://github.com/devmatheusassis/assis-files/issues)

## Autor
Desenvolvido por **Matheus Henrique de Assis** · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)

## Licença
[MIT](LICENSE). Os componentes de terceiros seguem as [próprias licenças](assis_files/web/vendor/LICENCAS.txt). Projeto independente, sem ligação com o Home Assistant ou o Google.
