<p align="right">
  <a href="README.en.md">English version</a>
</p>

<p align="center">
  <img src="primeflow.png" alt="PRIMEFLOW" width="220">
</p>

<h1 align="center">PRIMEFLOW — CRM de Prospecção</h1>

<p align="center">
  <strong>CRM de prospecção gratuito, sem cadastro e sem mensalidade.</strong><br>
  Um único arquivo HTML que roda 100% no navegador.
</p>

<p align="center">
  <a href="https://primeflow-phi.vercel.app"><strong>Testar a demo online</strong></a>
</p>

---

## O que é

O **PRIMEFLOW** é um CRM feito para quem prospecta empresas locais pelo WhatsApp. A maioria dos CRMs hoje é paga — e o plano "grátis", quando existe, costuma ser por tempo limitado. O PRIMEFLOW é diferente: **gratuito, sem cadastro, sem mensalidade e sem servidor**. Você abre o arquivo, importa seus contatos e começa a prospectar.

Tudo funciona em **um único `index.html`**: sem instalação, sem conta, sem nuvem. Seus dados ficam salvos no seu próprio navegador.

## Funcionalidades

- **Fila de contatos sequencial** — botão **INICIAR FILA** que passa contato por contato, com mensagem já personalizada e editável antes de abrir o WhatsApp
- **Envio manual pelo WhatsApp** — o CRM abre a conversa com a mensagem pronta; quem envia é você, no seu ritmo
- **Importação CSV** com bloqueio automático de duplicados
- **Mensagens personalizadas** com variáveis automáticas e modelos editáveis
- **Página de Vendas** — total vendido, número de vendas, ticket médio, vendas do mês e de hoje; botão **Venda concluída** direto no lead e registro manual com **Adicionar saldo**
- **Perfil simples:** só o seu nome, aplicado automaticamente em `{{seu_nome}}` nas mensagens; marca PRIMEFLOW fixa
- **Backup JSON** completo (leads, vendas, mensagens e perfil), com opção de substituir ou mesclar ao importar
- **Exportação CSV** da base de leads
- **Confirmação dupla** em ações destrutivas (apagar leads exige digitar `APAGAR`)
- Interface responsiva, pensada para usar também no celular

## Como usar

### Opção 1 — Demo online

Acesse **[primeflow-phi.vercel.app](https://primeflow-phi.vercel.app)** e use direto no navegador.

### Opção 2 — Arquivo local

1. Baixe o `index.html` deste repositório.
2. Abra o arquivo no navegador (Chrome, Edge, Firefox etc.).
3. Importe seus contatos por CSV ou cadastre manualmente.
4. Clique em **INICIAR FILA** e comece a prospectar.

Não precisa instalar nada. Se quiser, você também pode hospedar o arquivo em qualquer serviço de site estático (Vercel, Netlify, GitHub Pages).

## Importação CSV

O formato aceito é simples:

```csv
empresa;telefone;cidade
Empresa Exemplo;61 99999-0000;Brasília
Outra Empresa;62 98888-1111;Goiânia
```

- Aceita separador `;` ou `,`, com ou sem cabeçalho, e campos entre aspas
- A cidade vira a origem do lead e alimenta a variável `{{cidade}}`
- **Duplicados não entram:** telefone repetido — com ou sem `+55`, em qualquer formatação — é identificado automaticamente e bloqueado, para você nunca mandar mensagem repetida
- **Registros inválidos ficam de fora:** sem nome ou com telefone inválido não são importados
- Ao importar, o CRM mostra o resumo: quantos foram adicionados, quantos repetidos foram bloqueados e quantos inválidos foram ignorados

## Variáveis das mensagens

Nos modelos de mensagem você pode usar:

| Variável | O que entra |
|---|---|
| `{{empresa}}` | Nome da empresa do lead |
| `{{contato}}` | Nome do contato cadastrado |
| `{{cidade}}` | Cidade/origem do lead |
| `{{seu_nome}}` | Seu nome, do Perfil |

Se um campo estiver vazio, a variável some da mensagem sem quebrar a frase. Os modelos são editáveis na tela **Mensagens personalizadas** e a mensagem ainda pode ser ajustada na hora, dentro da fila, antes de abrir o WhatsApp.

## Vendas

Na página **Vendas** você acompanha o resultado da prospecção:

- Total vendido, número de vendas e ticket médio
- Vendas do mês e vendas de hoje
- Registro manual pelo botão **Adicionar saldo**
- Botão **Venda concluída** no lead: pede o valor, soma no total e marca o lead como **Fechado**
- Lançamentos podem ser editados ou excluídos, com os totais recalculando na hora

## Backup e seus dados

> **Aviso importante:** o PRIMEFLOW roda 100% no navegador e **seus dados ficam apenas neste navegador/dispositivo**. Não há nuvem nem conta. Limpar os dados do navegador ou trocar de aparelho pode apagar seus registros.

Por isso, faça backup com frequência:

- Em **Configurações**, use **Exportar backup JSON** para baixar tudo (leads, vendas, mensagens e perfil)
- Para restaurar, use **Importar backup** escolhendo **substituir** os dados atuais ou **mesclar** com os existentes
- Você também pode **baixar a planilha CSV** da base de leads

## Licença

Distribuído sob a licença [MIT](LICENSE). Use, copie, modifique e compartilhe livremente.

---

<p align="center">
  Criado por <a href="https://github.com/pedrocsec"><strong>PEDRO DEV</strong></a>
</p>
