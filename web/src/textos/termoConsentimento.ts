// TEXTO PROVISÓRIO: a psicóloga precisa revisar antes de convidar a paciente real.
// Cada item vira um parágrafo na tela. Para mudar o termo, edite só este arquivo.

export const TERMO_TITULO = 'Antes de começar'

export const TERMO_PARAGRAFOS: string[] = [
  'Este app é um canal entre você e a sua psicóloga para o que acontece entre as sessões: lembretes, tarefas e o diário do sono.',
  'O que guardamos: seu nome, CPF, telefone e e-mail; as respostas que você registrar (como os horários e a qualidade do seu sono); e se você abriu os lembretes que receber.',
  'Quem vê: somente você e a sua psicóloga. Ninguém mais tem acesso aos seus registros. Não usamos ferramentas de propaganda nem de rastreamento.',
  'Os lembretes que aparecem na tela do celular não mostram nenhuma informação sobre você ou o seu tratamento.',
  'Você pode, a qualquer momento, pedir à sua psicóloga para ver, corrigir ou apagar seus dados, ou parar de usar o app.',
]

export const TERMO_ACEITE = 'Confirmo meus dados e concordo'

// Tela de confirmação do cadastro (antes do termo).
export const CONFIRMACAO_INTRO = (psicologa: string) =>
  `${psicologa} cadastrou você como paciente com estes dados. Confira se estão certos:`
export const CONFIRMACAO_ERRADO =
  'Algum dado errado? Fale com sua psicóloga antes de confirmar: ela pode corrigir o cadastro.'
export const RECUSAR = 'Não reconheço este cadastro'
