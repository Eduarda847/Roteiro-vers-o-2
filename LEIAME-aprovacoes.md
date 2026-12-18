# Aprovação por e-mail, PDF e adiantamento: como ligar

## O que esta versão faz

- **Prestação de contas em PDF.** Em Despesas → Revisar e enviar para aprovação, o app gera a **Nota de Débito em PDF**, com tabela, gastos por dia da semana, dados de reembolso e as **fotos dos cupons e prints do Maps**.
- **Adiantamento.** Na nova aba **Adiant.**, o vendedor pede valor, destino, datas e motivo. O pedido gera um PDF e vai para aprovação.
- **Aprovação pelo e-mail.** O sistema envia sozinho um e-mail:
  - **Para:** o gestor do vendedor (padrão `anderson.o@systextil.com.br`, que o vendedor pode trocar em *Meus dados*)
  - **Cópia automática:** `aline.k@systextil.com.br` e `eduarda.c@systextil.com.br`
  - Vai com o **PDF anexado** e os botões **✔ Aprovar** e **✖ Reprovar**.
- **Depois da decisão:**
  - **Aprovado:** o financeiro (Aline) e o vendedor recebem um e-mail com o PDF e os dados de PIX ou conta, com cópia para as mesmas pessoas e para o gestor.
  - **Reprovado:** o vendedor recebe o motivo, com cópia para as mesmas pessoas.
- **Acompanhamento no app:**
  - o vendedor vê o status de cada pedido: Aguardando, Aprovado, Reprovado ou Pago;
  - o gestor vê tudo na aba **Gestão → Aprovações e pagamentos** e marca **Pago** quando o financeiro pagar.

Os e-mails (gestor padrão, financeiro e cópias) podem ser editados pela gestão em **Política → Editar política**.

---

## Passo 1: atualizar o banco (2 min)

Supabase → **SQL Editor → New query** → cole o conteúdo de `supabase/schema_v2_aprovacoes.sql` → **Run**.

## Passo 2: conta de envio de e-mail (Resend) (15 min + TI)

O sistema envia os e-mails pelo **Resend** (resend.com), que tem plano gratuito de 3.000 e-mails por mês.

1. Crie a conta em https://resend.com.
2. **Domains → Add Domain** → `systextil.com.br`.
3. O Resend mostra alguns registros DNS (TXT/MX). **Peça ao TI para incluí-los** no DNS do domínio e depois clique em **Verify**.
   - Sem o domínio verificado, o Resend só envia e-mails para o dono da conta, então os testes com o Anderson e a Aline não chegam.
4. **API Keys → Create API Key** (permissão *Sending access*) → copie a chave, que começa com `re_...`.

## Passo 3: segredos das funções no Supabase

Supabase → **Edge Functions → Secrets** → adicione:

| Nome | Valor |
|---|---|
| `RESEND_API_KEY` | a chave `re_...` do Resend |
| `EMAIL_REMETENTE` | `Viagem Comercial Systêxtil <viagem@systextil.com.br>` (o endereço precisa ser do domínio verificado) |
| `APP_URL` | o endereço do site na Vercel, ex.: `https://roteiro-rosy.vercel.app` |

## Passo 4: publicar as 2 funções

**Opção A: pelo painel do Supabase (sem instalar nada)**
1. **Edge Functions → Deploy a new function → Via Editor**.
2. Nome: `enviar-aprovacao`. Apague o código de exemplo, cole o conteúdo de `supabase/functions/enviar-aprovacao/index.ts` e clique em **Deploy**.
3. Repita com o nome `decidir` e o arquivo `supabase/functions/decidir/index.ts`.
4. Em **cada** função → **Details** (ou Settings) → **desligue "Enforce JWT verification" / "Verify JWT"** → Save.
   - As duas funções fazem a própria checagem: o login do vendedor e o código secreto do e-mail.

**Opção B: pelo Claude Code / Supabase CLI**
```bash
supabase login
supabase link --project-ref mwpbpumercqdfatpilhf
supabase functions deploy enviar-aprovacao --no-verify-jwt
supabase functions deploy decidir --no-verify-jwt
supabase secrets set RESEND_API_KEY=re_xxx EMAIL_REMETENTE="Viagem Comercial Systêxtil <viagem@systextil.com.br>" APP_URL=https://roteiro-rosy.vercel.app
```

## Passo 5: publicar o site

Envie para o GitHub os arquivos novos e alterados: `index.html`, `aprovar.html`, `LEIAME-aprovacoes.md` e a pasta `supabase/`. A Vercel publica sozinha.

## Passo 6: teste completo

1. No app, abra **Meus dados** e confira o **e-mail do seu gestor**.
2. Lance uma despesa com cupom e faça **Revisar e enviar para aprovação**.
3. O gestor recebe o e-mail com o PDF e clica em **Aprovar**. Abre uma página de confirmação; é preciso clicar em **Confirmar aprovação**.
4. A Aline (financeiro) e o vendedor recebem o e-mail de **APROVADO**, com os dados de reembolso.
5. No app, a solicitação aparece como **Aprovado · aguardando pagamento**. Depois do pagamento, a gestão marca **Pago** em Gestão.

## Segurança

- O vendedor **não consegue se autoaprovar**: só as funções do servidor criam e decidem solicitações, e o código secreto de cada e-mail nunca chega ao app.
- Cada código vale para **uma** decisão. Clicar de novo mostra "já foi aprovada".
- O botão do e-mail abre uma página de confirmação, e nada é aprovado sem o clique final. Isso evita aprovações por engano quando o antivírus do e-mail "visita" os links.
- Os PDFs ficam numa pasta privada do Supabase: o vendedor vê os dele e a gestão vê todos.
