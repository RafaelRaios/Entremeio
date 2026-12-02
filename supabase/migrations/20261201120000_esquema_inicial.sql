-- =====================================================================
-- Migração inicial – App psicóloga ↔ paciente (MVP)
-- Adaptada ao Supabase: login via auth.users + Row Level Security (RLS)
-- =====================================================================

create extension if not exists btree_gist with schema extensions;
set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- 1. USUÁRIOS
-- ---------------------------------------------------------------------
-- A senha fica no Supabase Auth (auth.users); aqui só o perfil.
create table psicologa (
    id            uuid        primary key references auth.users(id) on delete cascade,
    nome          text        not null,
    crp           text        not null unique,
    telefone      text,
    fuso_horario  text        not null default 'America/Maceio',
    criado_em     timestamptz not null default now()
);

-- O paciente pode ser cadastrado pela psicóloga ANTES de criar conta.
-- usuario_id é preenchido quando ele se cadastra com o mesmo e-mail.
create table paciente (
    id               bigint      generated always as identity primary key,
    usuario_id       uuid        unique references auth.users(id) on delete set null,
    criado_por       uuid        not null references psicologa(id),
    nome             text        not null,
    email            text        unique,
    telefone         text,
    data_nascimento  date,
    fuso_horario     text        not null default 'America/Maceio',
    criado_em        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. VÍNCULO (o "tratamento")
-- ---------------------------------------------------------------------
create table vinculo (
    id             bigint      generated always as identity primary key,
    psicologa_id   uuid        not null references psicologa(id),
    paciente_id    bigint      not null references paciente(id),
    status         text        not null default 'ativo'
                   check (status in ('convidado','ativo','pausado','encerrado')),
    data_inicio    date        not null default current_date,
    data_fim       date,
    valor_sessao   numeric(10,2),
    criado_em      timestamptz not null default now(),
    unique (id, psicologa_id)
);

create unique index vinculo_ativo_unico
    on vinculo (psicologa_id, paciente_id)
    where status in ('convidado','ativo','pausado');

-- ---------------------------------------------------------------------
-- 3. AGENDA
-- ---------------------------------------------------------------------
create table disponibilidade (
    psicologa_id  uuid     not null references psicologa(id) on delete cascade,
    dia_semana    smallint not null check (dia_semana between 0 and 6),  -- 0 = domingo
    hora_inicio   time     not null,
    duracao_min   smallint not null default 50 check (duracao_min > 0),
    primary key (psicologa_id, dia_semana, hora_inicio)
);

create table bloqueio (
    id            bigint      generated always as identity primary key,
    psicologa_id  uuid        not null references psicologa(id) on delete cascade,
    inicio        timestamptz not null,
    fim           timestamptz not null,
    motivo        text,
    check (fim > inicio)
);

create table sessao (
    id            bigint      generated always as identity primary key,
    vinculo_id    bigint      not null,
    psicologa_id  uuid        not null,
    inicio        timestamptz not null,
    fim           timestamptz not null,
    modalidade    text        not null default 'presencial'
                  check (modalidade in ('presencial','online')),
    status        text        not null default 'agendada'
                  check (status in ('agendada','confirmada','realizada',
                                    'falta','cancelada','remarcada')),
    remarcada_de  bigint      references sessao(id),
    criado_em     timestamptz not null default now(),
    check (fim > inicio),
    foreign key (vinculo_id, psicologa_id) references vinculo(id, psicologa_id),
    exclude using gist (
        psicologa_id with =,
        tstzrange(inicio, fim) with &&
    ) where (status not in ('cancelada','remarcada'))
);

-- Prontuário: só a psicóloga lê (sem policy para paciente).
create table evolucao (
    id          bigint      generated always as identity primary key,
    sessao_id   bigint      not null references sessao(id),
    texto       text        not null,
    criado_em   timestamptz not null default now(),
    editado_em  timestamptz
);

-- ---------------------------------------------------------------------
-- 4. ATIVIDADES
-- ---------------------------------------------------------------------
-- psicologa_id nulo = modelo do sistema (ex.: "Diário do sono")
create table modelo_atividade (
    id            bigint      generated always as identity primary key,
    psicologa_id  uuid        references psicologa(id) on delete cascade,
    titulo        text        not null,
    tipo          text        not null
                  check (tipo in ('texto_livre','carta','registro_diario',
                                  'escala','checklist','leitura')),
    instrucoes    text,
    campos        jsonb,
    criado_em     timestamptz not null default now()
);

create table atividade (
    id                bigint      generated always as identity primary key,
    vinculo_id        bigint      not null references vinculo(id),
    modelo_id         bigint      references modelo_atividade(id),
    sessao_origem_id  bigint      references sessao(id),
    titulo            text        not null,
    instrucoes        text,
    prazo             timestamptz,
    recorrencia       text        check (recorrencia in ('unica','diaria','semanal')),
    status            text        not null default 'pendente'
                      check (status in ('pendente','em_andamento','entregue',
                                        'revisada','cancelada')),
    criado_em         timestamptz not null default now()
);

create table entrega (
    id                    bigint      generated always as identity primary key,
    atividade_id          bigint      not null references atividade(id),
    texto                 text,
    respostas             jsonb,
    enviado_em            timestamptz not null default now(),
    lida_em               timestamptz,
    comentario_psicologa  text
);

create table anexo (
    id           bigint      generated always as identity primary key,
    entrega_id   bigint      not null references entrega(id) on delete cascade,
    url_arquivo  text        not null,     -- caminho no Supabase Storage
    tipo_mime    text        not null,
    tamanho_b    bigint,
    enviado_em   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. NOTIFICAÇÕES (teste da higiene do sono)
-- ---------------------------------------------------------------------
-- Lembrete recorrente ligado a uma atividade.
-- Ex.: "Desligar as telas" às 21:00 todos os dias.
create table lembrete (
    id            bigint      generated always as identity primary key,
    atividade_id  bigint      not null references atividade(id) on delete cascade,
    mensagem      text        not null,
    hora          time        not null,               -- no fuso do paciente
    dias_semana   smallint[]  not null default '{0,1,2,3,4,5,6}',
    ativo         boolean     not null default true,
    ultimo_envio  timestamptz,
    criado_em     timestamptz not null default now()
);

-- "Endereço" de push de cada aparelho (um usuário pode ter vários).
create table inscricao_push (
    id          bigint      generated always as identity primary key,
    usuario_id  uuid        not null references auth.users(id) on delete cascade,
    endpoint    text        not null unique,
    p256dh      text        not null,
    auth        text        not null,
    criado_em   timestamptz not null default now()
);

-- Registro de cada envio: mostra se a paciente abriu a notificação.
create table envio_notificacao (
    id           bigint      generated always as identity primary key,
    lembrete_id  bigint      not null references lembrete(id) on delete cascade,
    enviado_em   timestamptz not null default now(),
    aberto_em    timestamptz
);

-- ---------------------------------------------------------------------
-- Índices
-- ---------------------------------------------------------------------
create index on paciente  (criado_por);
create index on vinculo   (paciente_id);
create index on sessao    (vinculo_id);
create index on sessao    (psicologa_id, inicio);
create index on atividade (vinculo_id, status);
create index on entrega   (atividade_id);
create index on lembrete  (atividade_id) where ativo;
create index on inscricao_push (usuario_id);
create index on envio_notificacao (lembrete_id);

-- =====================================================================
-- 6. SEGURANÇA (RLS)
-- O site fala direto com o banco usando a chave pública, então TODA
-- tabela precisa de RLS. Sem policy = ninguém acessa.
-- =====================================================================

-- Funções auxiliares (security definer evita recursão entre policies)
create function eh_psicologa_do_vinculo(v bigint) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (select 1 from vinculo where id = v and psicologa_id = auth.uid());
$$;

create function eh_paciente_do_vinculo(v bigint) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from vinculo vi join paciente p on p.id = vi.paciente_id
        where vi.id = v and p.usuario_id = auth.uid()
    );
$$;

create function vinculo_da_atividade(a bigint) returns bigint
language sql stable security definer set search_path = public as $$
    select vinculo_id from atividade where id = a;
$$;

create function eh_paciente_da_psicologa(ps uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from vinculo vi join paciente p on p.id = vi.paciente_id
        where vi.psicologa_id = ps and p.usuario_id = auth.uid()
          and vi.status in ('ativo','pausado')
    );
$$;

create function eh_psicologa_do_paciente(pac bigint) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (select 1 from vinculo where paciente_id = pac and psicologa_id = auth.uid());
$$;

alter table psicologa          enable row level security;
alter table paciente           enable row level security;
alter table vinculo            enable row level security;
alter table disponibilidade    enable row level security;
alter table bloqueio           enable row level security;
alter table sessao             enable row level security;
alter table evolucao           enable row level security;
alter table modelo_atividade   enable row level security;
alter table atividade          enable row level security;
alter table entrega            enable row level security;
alter table anexo              enable row level security;
alter table lembrete           enable row level security;
alter table inscricao_push     enable row level security;
alter table envio_notificacao  enable row level security;

-- psicologa: cada uma vê e edita só o próprio perfil;
-- o paciente vê o perfil da psicóloga dele.
create policy psicologa_propria on psicologa for all to authenticated
    using (id = auth.uid()) with check (id = auth.uid());
create policy psicologa_vista_pelo_paciente on psicologa for select to authenticated
    using (eh_paciente_da_psicologa(id));

-- paciente
create policy paciente_pela_psicologa on paciente for all to authenticated
    using (criado_por = auth.uid() or eh_psicologa_do_paciente(id))
    with check (criado_por = auth.uid() or eh_psicologa_do_paciente(id));
create policy paciente_proprio on paciente for select to authenticated
    using (usuario_id = auth.uid());

-- vinculo
create policy vinculo_psicologa on vinculo for all to authenticated
    using (psicologa_id = auth.uid()) with check (psicologa_id = auth.uid());
create policy vinculo_paciente on vinculo for select to authenticated
    using (eh_paciente_do_vinculo(id));

-- agenda
create policy disponibilidade_psicologa on disponibilidade for all to authenticated
    using (psicologa_id = auth.uid()) with check (psicologa_id = auth.uid());
create policy disponibilidade_paciente on disponibilidade for select to authenticated
    using (eh_paciente_da_psicologa(psicologa_id));

create policy bloqueio_psicologa on bloqueio for all to authenticated
    using (psicologa_id = auth.uid()) with check (psicologa_id = auth.uid());

create policy sessao_psicologa on sessao for all to authenticated
    using (psicologa_id = auth.uid()) with check (psicologa_id = auth.uid());
create policy sessao_paciente on sessao for select to authenticated
    using (eh_paciente_do_vinculo(vinculo_id));

-- prontuário: só psicóloga
create policy evolucao_psicologa on evolucao for all to authenticated
    using (exists (select 1 from sessao s where s.id = sessao_id and s.psicologa_id = auth.uid()))
    with check (exists (select 1 from sessao s where s.id = sessao_id and s.psicologa_id = auth.uid()));

-- modelos
create policy modelo_psicologa on modelo_atividade for all to authenticated
    using (psicologa_id = auth.uid()) with check (psicologa_id = auth.uid());
create policy modelo_sistema on modelo_atividade for select to authenticated
    using (psicologa_id is null);

-- atividades
create policy atividade_psicologa on atividade for all to authenticated
    using (eh_psicologa_do_vinculo(vinculo_id)) with check (eh_psicologa_do_vinculo(vinculo_id));
create policy atividade_paciente on atividade for select to authenticated
    using (eh_paciente_do_vinculo(vinculo_id));

-- entregas: paciente envia e lê; psicóloga lê, marca como lida e comenta
create policy entrega_paciente_le on entrega for select to authenticated
    using (eh_paciente_do_vinculo(vinculo_da_atividade(atividade_id)));
create policy entrega_paciente_envia on entrega for insert to authenticated
    with check (eh_paciente_do_vinculo(vinculo_da_atividade(atividade_id))
                and lida_em is null and comentario_psicologa is null);
create policy entrega_psicologa_le on entrega for select to authenticated
    using (eh_psicologa_do_vinculo(vinculo_da_atividade(atividade_id)));
create policy entrega_psicologa_comenta on entrega for update to authenticated
    using (eh_psicologa_do_vinculo(vinculo_da_atividade(atividade_id)))
    with check (eh_psicologa_do_vinculo(vinculo_da_atividade(atividade_id)));

create policy anexo_acesso on anexo for select to authenticated
    using (exists (select 1 from entrega e where e.id = entrega_id));  -- herda RLS de entrega
create policy anexo_paciente_envia on anexo for insert to authenticated
    with check (exists (
        select 1 from entrega e
        where e.id = entrega_id
          and eh_paciente_do_vinculo(vinculo_da_atividade(e.atividade_id))));

-- lembretes
create policy lembrete_psicologa on lembrete for all to authenticated
    using (eh_psicologa_do_vinculo(vinculo_da_atividade(atividade_id)))
    with check (eh_psicologa_do_vinculo(vinculo_da_atividade(atividade_id)));
create policy lembrete_paciente on lembrete for select to authenticated
    using (eh_paciente_do_vinculo(vinculo_da_atividade(atividade_id)));

-- inscrições de push: cada um cuida das suas
create policy inscricao_propria on inscricao_push for all to authenticated
    using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- envios: psicóloga e paciente leem; quem envia é o servidor (service role)
create policy envio_leitura on envio_notificacao for select to authenticated
    using (exists (select 1 from lembrete l where l.id = lembrete_id));  -- herda RLS de lembrete

-- =====================================================================
-- 7. Quando alguém cria conta, liga ao paciente cadastrado com o mesmo e-mail
-- =====================================================================
create function public.ligar_paciente_ao_cadastro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    update paciente set usuario_id = new.id
    where lower(email) = lower(new.email) and usuario_id is null;
    return new;
end;
$$;

create trigger ao_criar_usuario
    after insert on auth.users
    for each row execute function public.ligar_paciente_ao_cadastro();

-- =====================================================================
-- 8. Modelo de sistema: Diário do sono
-- =====================================================================
insert into modelo_atividade (psicologa_id, titulo, tipo, instrucoes, campos) values (
    null,
    'Diário do sono',
    'registro_diario',
    'Preencha logo ao acordar, sobre a noite anterior.',
    '[
      {"chave":"hora_deitou",     "rotulo":"Que horas você deitou?",            "tipo":"hora"},
      {"chave":"hora_dormiu",     "rotulo":"Mais ou menos que horas dormiu?",   "tipo":"hora"},
      {"chave":"despertares",     "rotulo":"Quantas vezes acordou à noite?",    "tipo":"numero"},
      {"chave":"hora_acordou",    "rotulo":"Que horas acordou?",                "tipo":"hora"},
      {"chave":"qualidade",       "rotulo":"Como foi o sono? (1 a 5)",          "tipo":"escala", "min":1, "max":5},
      {"chave":"telas_antes",     "rotulo":"Usou telas na última hora antes de deitar?", "tipo":"sim_nao"},
      {"chave":"observacoes",     "rotulo":"Algo que queira registrar?",        "tipo":"texto"}
    ]'::jsonb
);
