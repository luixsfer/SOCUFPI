# Meu semestre · UFPI · 2027.1

## Atualizar uma instalação local

Se você já usou a versão com login, aguarde **Salvo na conta** e feche o servidor anterior com Ctrl+C. Faça uma cópia de segurança da pasta **dados**. Extraia o novo ZIP e copie o conteúdo de **Meu-Semestre-UFPI** para a pasta anterior, no mesmo nível de **Iniciar.cmd**, substituindo os arquivos do aplicativo. Mantenha a pasta **dados** nessa pasta. O pacote vem sem contas e sem banco de dados. Abra **Iniciar.cmd** de novo.

## Testar no Windows

1. Extraia o ZIP inteiro para uma pasta. Abra **Iniciar.cmd**.
2. Mantenha a janela do servidor aberta. Se o navegador não abrir, acesse [http://127.0.0.1:3000](http://127.0.0.1:3000).
3. Se o iniciador pedir uma instalação, instale o [Node.js 24 LTS](https://nodejs.org/) e abra o iniciador novamente. O projeto usa apenas recursos do Node.js.
4. Selecione **Criar conta**, escolha um usuário e defina uma senha exclusiva de 10 a 128 caracteres. Guarde esses dados. Esta versão não envia e-mails de recuperação.
5. Abra o curso, altere o quadro e aguarde **✓ Salvo na conta**. Para testar outra sessão, entre com o mesmo usuário em uma janela privada. Para trocar de conta, clique em **Sair**.

O servidor local fica acessível apenas neste computador. O site publicado precisa de um endereço HTTPS e de um banco persistente para que vários aparelhos vejam os mesmos dados. Abrir um HTML avulso não inicia o servidor. Uma sessão válida dura até 14 dias.

## Trazer progresso do arquivo antigo

No modelo anterior, abra **Meu progresso → Exportar progresso**. Em seguida, entre na conta do novo site, escolha o mesmo curso e use **Meu progresso → Importar progresso**. A importação substitui o planejamento daquele curso após confirmação. Arquivos antigos de Civil podem não conter o identificador do curso. Confira o curso antes de confirmar.

Se já tiver contas locais e desejar levá-las para a publicação, pare o servidor antes de copiar a pasta de dados inteira para um volume vazio. Não substitua um banco que já tenha contas em uso. Também é possível transferir só o planejamento com o JSON.

## Publicar

Use **uma instância de Node.js 24 ou Docker** com volume gravável. Há uma página de entrada, o seletor original e oito páginas individuais na pasta `public`. O servidor entrega o login antes de abrir o seletor ou um curso a quem estiver sem sessão.

1. Envie o projeto à hospedagem, sem a pasta de dados pessoais. Configure o domínio HTTPS da aplicação. O proxy deve encaminhar o tráfego ao processo Node na porta interna configurada.
2. Configure `NODE_ENV=production` e `PUBLIC_ORIGIN=https://seu-dominio.com.br`. Substitua o exemplo pelo endereço exato do site, sem barra final e sem subpasta.
3. Monte um disco persistente em `/data` e defina `DATA_DIR=/data`. Garanta permissão de escrita para o processo. No Docker, o usuário é `node`. O arquivo principal é `planos.sqlite`. Mantenha também os arquivos auxiliares do SQLite no mesmo volume. A porta padrão é 3000 e pode ser ajustada em `PORT`.
4. Inicie com `node server.mjs` ou use o Dockerfile incluído. O endereço `/health` responde quando o servidor está ativo. Uma hospedagem que aceita apenas HTML estático não executará as contas.
5. Teste em dois aparelhos com o endereço publicado. Confirme que o estado reaparece após reiniciar o serviço e após uma nova implantação. Faça backups periódicos do volume. Para uma cópia comum de arquivos, pare o serviço antes. Mantenha o banco fora das pastas públicas e do repositório.

### Exemplo com Docker atrás de um proxy HTTPS

```sh
docker build -t meu-semestre .
docker volume create semestre-dados
docker run -d --name semestre --restart unless-stopped -p 127.0.0.1:3000:3000 -e PUBLIC_ORIGIN=https://seu-dominio.com.br -v semestre-dados:/data meu-semestre
```

O proxy HTTPS deve estar no mesmo host neste exemplo. Em uma plataforma gerenciada, use o encaminhamento e o volume oferecidos pela hospedagem. A aplicação não inclui domínio, certificado ou serviço de hospedagem.

## Como funcionam os horários

**O filtro “Só 2027.1 e horários manuais” abre desmarcado**, inclusive em contas antigas. Ele vale apenas enquanto você estiver com o curso aberto. Ativá-lo esconde as sugestões históricas e mantém as escolhas já feitas no quadro.

Os horários cadastrados por você aparecem primeiro, seguidos dos registros de 2027.1 e das referências de outros semestres. A lista ordena as referências por número de semestres distintos em que aquele horário apareceu para a disciplina. O desempate favorece o registro mais recente. “Mais frequente” indica o maior número de ocorrências entre as referências disponíveis, com pelo menos dois semestres. “Registro isolado” indica um só semestre na base.

Abra uma matéria e clique em **Ver semestres e fontes**. Na lista, o símbolo ↗ abre a fonte disponível. Nos dados anteriores a esta atualização, pode haver um único link para o registro mais recente. No quadro, no PNG e no PDF, cada referência mostra o último semestre identificado. Os horários históricos servem para simular. Confira oferta, turma, turno e vagas no SIGAA antes da matrícula.

**Pegar todas do período** procura incluir o maior número de disciplinas sem conflitos nem alteração das suas reservas. Entre combinações com a mesma quantidade de disciplinas, dá prioridade aos horários manuais e de 2027.1 e considera a ordem das referências. Para usar apenas os registros de 2027.1 e seus horários manuais, marque o filtro antes da seleção.

### Cobertura em 12/12/2026

Cada disciplina aparece em uma única coluna, com prioridade para os registros de 2027.1. Em Matemática, a opção **Incluir códigos antigos** libera as simulações de outra matriz. Verifique as equivalências na coordenação. Em Arquitetura e Cartográfica, referências relacionadas pelo nome e pela carga horária indicam o código usado na fonte.

| Curso | Com registro de 2027.1 | Apenas histórico | Só com código antigo opcional | Sem horário | Total |
|---|---:|---:|---:|---:|---:|
| Arquitetura e Urbanismo | 10 | 42 | 0 | 17 | 69 |
| Engenharia Cartográfica e de Agrimensura | 8 | 46 | 0 | 28 | 82 |
| Engenharia Civil | 13 | 56 | 0 | 24 | 93 |
| Engenharia Elétrica | 5 | 79 | 0 | 31 | 115 |
| Matemática · Bacharelado | 1 | 20 | 18 | 8 | 47 |
| Engenharia de Materiais | 2 | 68 | 0 | 22 | 92 |
| Engenharia Mecânica | 8 | 63 | 0 | 22 | 93 |
| Engenharia de Produção | 5 | 64 | 0 | 26 | 95 |
| **Total** | **52** | **438** | **18** | **178** | **686** |

A base é parcial. Das 438 disciplinas com histórico disponível por padrão, 341 têm pelo menos um horário que se repetiu em dois ou mais semestres. As outras 97 têm apenas registros isolados por horário. A falta de registro indica que o planejador não tem um horário verificável para aquela disciplina.

- **Horarios-2027-1.csv** mantém as 57 combinações de disciplina e horário em 52 disciplinas da base inicial. Registros por docente podem pertencer a outro curso ou turno.
- **Novas-referencias.csv** reúne os 79 registros adicionais de 27 disciplinas que estavam sem horário. Traz o semestre e a fonte de cada registro, de páginas públicas do SIGAA e editais da UFPI. Foram usados apenas períodos regulares. Os horários de férias e referências com carga horária diferente ficaram de fora. Em Matemática, a relação de Análise I com Análise Real I consta no [PPC da UFPI, página 128](https://ufpi.br/images/Portarias%202026/CEPEX%20989.pdf#page=131).

### Consulta no servidor

Ao iniciar, o servidor tenta ler os formulários públicos da UFPI com ano 2027 e período 1. Repete a verificação a cada 12 horas e guarda as respostas utilizáveis no volume. Para cursos sem retorno reconhecido, tenta consultar as páginas públicas de docentes de referência, com intervalo entre requisições e frequência de até uma rodada por semana. A consulta de docentes pode demorar vários minutos. Não usa os dados da conta do aluno. As opções de horário são agrupadas pelo código da disciplina. As informações públicas não confirmam vagas, matrícula ou equivalência.

A consulta depende da disponibilidade e da estrutura do SIGAA. A resposta real dos formulários não pôde ser validada nesta preparação. Foram testados o processamento de exemplos de tabelas, a importação e o armazenamento. Se o SIGAA exigir verificação manual, não devolver dados reconhecidos ou estiver inacessível, o site mantém a base disponível. O quadro informa a data da consulta ou a da base parcial. Confira a turma na [página pública da UFPI](https://sigaa.ufpi.br/sigaa/public/turmas/listar.jsf) antes de tomar uma decisão de matrícula.

- Para atualizar sob demanda, execute `node sigaa.mjs` com o mesmo `DATA_DIR` da aplicação.
- Para desativar a rodada de docentes, defina `SIGAA_DOCENTES=0`. Para desativar toda consulta automática, use `SIGAA_AUTO=0`.
- Um horário adicionado manualmente dentro de um planejamento fica apenas na conta correspondente.

### Importação pelo responsável do site

Se tiver a tabela oficial, pode carregar as turmas por curso sem editar os HTMLs. Crie um CSV UTF-8 separado por ponto e vírgula com as colunas abaixo. Inclua uma linha por horário. Use o código completo e, em turmas com mais de um bloco, separe os blocos por espaço.

```csv
periodo;codigo;horario
2027.1;DES0008;2T3 35T34
```

Execute `node sigaa.mjs importar civil arquivo.csv`. Use o mesmo volume do servidor. Os cursos aceitos são `arquitetura`, `cartografica`, `civil`, `eletrica`, `matematica`, `materiais`, `mecanica` e `producao`. Cada código informado deve incluir todas as opções atuais daquela disciplina. O exemplo demonstra o formato com um registro de docente. Confira a oferta do curso antes de importar. Uma nova consulta válida do curso pode substituir a importação. Desative a atualização automática se preferir manter uma base revisada manualmente.

## Verificação

Execute `node --test test/app.test.mjs` no diretório do projeto. Os testes usam um banco temporário e cobrem autenticação, isolamento por usuário e curso, persistência, conflitos, oito grades, reabertura do filtro, referências, seleção em lote, reserva de horários, leitura de tabelas e importação. Quando a rede local está bloqueada, defina `TEST_IN_PROCESS=1` para executar as requisições dentro do processo do servidor.
