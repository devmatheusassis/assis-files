[English](../SECURITY.md)

# Segurança e privacidade

## O que o app acessa
- **Pastas do Home Assistant:** configuração, apps, dados dos apps, backup, mídia, compartilhada e certificados, para ler e gravar.
- **API do Home Assistant:** nomes de entidades e ações para as sugestões, verificar a configuração e recarregar o YAML.
- **Supervisor:** só para ler e mudar se o próprio app aparece na barra lateral.
- **Google Drive:** só depois que você liga. O app lê a autorização da integração Google Drive em `.storage`, sem gravar nada lá, e fala direto com o Google. Se a integração usa o Home Assistant Cloud, a renovação passa por ele.
- **Internet:** nada além disso. Não há coleta de dados.

## Proteções
- **Proteção contra acesso total**, ligada de fábrica: o servidor só aceita caminhos dentro de `homeassistant` e recusa excluir, mover ou renomear o que o Home Assistant precisa. Qualquer administrador pode desligar, depois de confirmar.
- Só atende pedidos vindos do Home Assistant, que exige login de administrador. Não abre porta na rede.
- Caminhos e links que saem das pastas liberadas são recusados, inclusive dentro de pacotes extraídos.
- Páginas HTML nunca são abertas dentro do Home Assistant, só como texto.
- O Git roda sem ganchos e sem programas externos do repositório.
- O arquivo é gravado à parte e trocado de uma vez: uma queda de energia não o deixa pela metade.
- Versões e lixeira ficam nos dados do app, com acesso restrito. **Ajustes → Atividade** mostra quem mudou o quê.

Rascunhos não salvos ficam no navegador, exceto os de arquivos com senhas, chaves ou dados internos.

## Encontrou uma falha?
Não abra um relato público. Use **Security → Report a vulnerability** no GitHub.
