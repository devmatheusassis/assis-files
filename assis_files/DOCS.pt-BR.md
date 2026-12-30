# Assis Files

Gerenciador de arquivos e editor para o Home Assistant.

[English](https://github.com/devmatheusassis/assis-files/blob/main/assis_files/DOCS.md)

## Começar
1. Inicie o app e abra.
2. Para usar em português, abra **Settings → Language → Português (Brasil)**. Vale para todos que usam o app.
3. Aceite **Mostrar na barra lateral**, ou ligue depois em **Ajustes**.
4. Em **Arquivos**, abra **homeassistant**: é a pasta de configuração do Home Assistant.

## Arquivos
- **Barra de endereço:** toque em uma pasta do caminho para abrir, ou na seta ao lado para ver as subpastas. Toque no lápis para digitar ou colar um caminho, como `/homeassistant/www`.
- **Voltar, avançar e subir:** setas ao lado do caminho.
- **Tamanho de tudo:** em **Ajustes**, mude a tela toda, só as letras, a letra do editor ou a altura da lista. Vale por aparelho.
- **Selecionar vários:** no celular, segure um item. No computador, use a caixa ao lado do nome, `Ctrl` ou `Shift`.
- **Copiar ou mover:** escolha a opção, abra a pasta de destino e toque em **Colar aqui**.
- **Enviar:** botão **Novo**, ou arraste do computador para a lista.
- **Itens ocultos** (nome começa com ponto): toque no olho, na árvore de pastas.
- **Lixeira:** guarda o que foi excluído por 30 dias. Itens com mais de 1 GB são apagados de vez, com aviso.

## Editor
- **Salvar:** botão ou `Ctrl+S`. A versão anterior vai para o **Histórico** do arquivo (relógio).
- **Backup antes de salvar:** ligado de fábrica. Em **Ajustes** dá para também criar uma cópia `.bak` na mesma pasta.
- **Erros:** o app confere YAML, JSON, Python, TOML e XML e pede confirmação antes de salvar com erro.
- **Depois de mudar um YAML:** toque em **Verificar** e, se estiver certo, em **Recarregar o YAML**.
- **Arquivos travados:** dados internos, bancos e chaves abrem só para leitura. **Liberar edição** destrava.
- **Arquivos acima de 5 MB:** aparece só o final, para leitura.

| Atalho | O que faz |
|---|---|
| `Ctrl+S` | Salvar |
| `Ctrl+F` | Localizar e substituir no arquivo |
| `Ctrl+P` | Procurar um arquivo pelo nome |
| `Ctrl+Shift+F` | Procurar texto nos arquivos |
| `Ctrl+L` | Digitar um caminho |
| `Alt+↑` | Subir uma pasta |
| `F2`, `Delete` | Renomear ou excluir o item selecionado |

## Histórico e controle de versão
- **Histórico:** automático, por arquivo. Guarda até 50 versões por 90 dias.
- **Versões (Git):** para a pasta inteira, com uma descrição para cada gravação. Comece em **Versões → Começar nesta pasta**.
- Na configuração, o app cria um `.gitignore` que deixa de fora `secrets.yaml`, `.storage`, bancos e registros. Se a pasta já tem um `.gitignore`, ele não é alterado.
- Tudo fica no seu servidor. Para enviar ao GitHub, use o Git por um terminal, e só para repositório privado.

## Google Drive
Precisa da integração **Google Drive** do Home Assistant, a mesma dos backups. Se ela existir, aparece **Drive** no menu. Toque em **Ligar** para usar.

- Os arquivos vão para a pasta **Assis Files** do seu Drive. Pastas são enviadas como `.zip`.
- O Google só mostra o que foi enviado pelo Home Assistant e pelo Assis Files. O resto do seu Drive não aparece.
- Os backups do Home Assistant aparecem, mas só podem ser apagados pela tela de backups dele.

## Segurança
- **Proteção contra acesso total**, em **Ajustes → Segurança**, vem ligada. Enquanto está ligada:
  - só a pasta `homeassistant` fica acessível; `addons`, `addon_configs`, `share`, `media`, `backup` e `ssl` ficam escondidas;
  - o que o Home Assistant precisa para funcionar pode ser editado, mas não excluído, movido nem renomeado: os arquivos principais de configuração, senhas, dados internos, banco de dados, `custom_components` e os arquivos e pastas incluídos a partir do `configuration.yaml`.
- Desligar a proteção pede confirmação e vale para todos que usam o app.
- Toda exclusão pede confirmação.
- Só administradores abrem o Assis Files, e só por dentro do Home Assistant.
- Com a proteção desligada, o app lê e grava nas pastas de configuração, apps, dados dos apps, backup, mídia, compartilhada e certificados.
- O histórico guarda cópias do que você edita, inclusive de `secrets.yaml`, e entra no backup do app. Proteja seus backups com senha. A lixeira não entra.

## Problemas comuns
- **Drive não aparece:** confira se a integração Google Drive está ativa e recarregue a página.
- **"O Google não aceita mais esta autorização":** reconecte a integração Google Drive no Home Assistant.
- **Mudança não fez efeito:** verifique a configuração e recarregue o YAML. Mudanças em integrações pedem reiniciar o Home Assistant.

## Autor
Desenvolvido por Matheus Henrique de Assis · [LinkedIn](https://www.linkedin.com/in/matheusdeassis)
