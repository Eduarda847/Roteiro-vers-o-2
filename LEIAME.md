# Viagem comercial Systêxtil: publicação (Supabase + Vercel)

São 4 passos, cerca de 20 minutos no total.

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html` | O app (agenda, despesas, cupons, política, gestão, nota de débito) |
| `supabase-shim.js` | Login e conexão com o Supabase |
| `config.js` | Endereço e chave pública do Supabase (você preenche) |
| `vercel.json` | Configuração da Vercel |
| `supabase/schema.sql` | Cria tabelas, regras de acesso e a pasta dos cupons |

---

## 1. Preparar o banco (Supabase)

1. Entre no projeto em https://supabase.com/dashboard (projeto `mwpbpumercqdfatpilhf`).
2. Abra **SQL Editor → New query**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
   Isso cria:
   - as tabelas `perfis`, `visitas`, `despesas`, `config` e `gestores`;
   - as regras de acesso: cada vendedor vê só o que é dele, o gestor vê todos, e só o gestor altera a política;
   - a pasta privada `cupons` no Storage, para as fotos.
   - A política comercial e o destinatário (Intersys) já entram cadastrados.

## 2. Colocar a chave no app

1. No Supabase: **Project Settings → API**.
2. Copie a chave **anon / public**.
3. Abra `config.js` e troque `COLE_AQUI_A_CHAVE_ANON_PUBLIC` por ela.

> ⚠️ Use só a chave **anon / public**. **Nunca** coloque a `service_role` no site: ela ignora todas as regras de acesso.

## 3. Publicar na Vercel

**Opção A: pelo GitHub (recomendado, porque as atualizações ficam automáticas)**
1. Crie um repositório no GitHub e envie todos os arquivos desta pasta.
2. Na Vercel: **Add New → Project → Import** o repositório.
3. Framework Preset: **Other**. Não precisa de build. Clique em **Deploy**.

**Opção B: pela linha de comando**
```bash
npm i -g vercel
cd rota-supabase
vercel --prod
```

Ao final, a Vercel mostra o endereço do site (ex.: `https://viagem-systextil.vercel.app`).

## 4. Ligar o login ao endereço do site

No Supabase: **Authentication → URL Configuration**
- **Site URL:** o endereço da Vercel (ex.: `https://viagem-systextil.vercel.app`)
- **Redirect URLs:** adicione o mesmo endereço

Sem isso, os links de "confirmar e-mail" e "esqueci minha senha" não voltam para o app.

---

## Tornar-se gestor

1. Abra o site, clique em **Criar minha conta** e confirme o e-mail.
2. No Supabase, **SQL Editor**, rode (trocando o e-mail):
```sql
insert into public.gestores (user_id)
select id from auth.users where email = 'seu.email@systextil.com.br'
on conflict do nothing;
```
3. Recarregue o app: a aba **Gestão** aparece e o botão **Editar política** fica liberado.

Para tirar alguém da gestão: `delete from public.gestores where user_id = (select id from auth.users where email = '...');`

## Controlar quem pode criar conta

Por padrão, qualquer pessoa com o link consegue criar uma conta. Mesmo assim, ela só enxerga os próprios lançamentos: não vê os dados de ninguém. Para fechar o acesso de vez:

- **Authentication → Sign In / Providers → Email → desligue "Allow new users to sign up"**.
- Cadastre os vendedores você mesmo em **Authentication → Users → Add user → Send invitation**. Eles recebem o convite por e-mail e criam a senha.

## E-mails de confirmação e senha

O envio de e-mail padrão do Supabase tem limite baixo (poucos e-mails por hora) e é só para testes. Para a equipe toda, configure o SMTP da empresa em **Authentication → Emails → SMTP Settings** (o Microsoft 365 / Outlook serve).

## Como os vendedores usam

- Abrir o link do site no celular e, no navegador, **Adicionar à tela inicial**.
- Na primeira entrada: criar a conta e preencher **Meus dados** (CNPJ/CPF, PIX ou conta bancária).
- **Próxima ação no Outlook:** dentro da visita, o botão **"Adicionar ao meu Outlook"** abre o compromisso já preenchido.
- **Prestação de contas:** Despesas → escolher o período → **Revisar e enviar ao financeiro** → **Enviar planilha ao financeiro**.
  - **No celular:** abre o compartilhar com a **planilha já anexada**. Escolha o Outlook, e o e-mail vem com assunto e resumo.
  - **No computador:** a planilha é baixada e o e-mail abre preenchido. É só anexar e enviar.
