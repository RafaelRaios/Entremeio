export function soDigitos(s: string): string {
  return s.replace(/\D/g, '')
}

/** 000.000.000-00 enquanto a pessoa digita. */
export function mascaraCpf(valor: string): string {
  const d = soDigitos(valor).slice(0, 11)
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
}

/** (00) 00000-0000 ou (00) 0000-0000 enquanto a pessoa digita. */
export function mascaraTelefone(valor: string): string {
  const d = soDigitos(valor).slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

export function cpfValido(valor: string): boolean {
  const c = soDigitos(valor)
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false
  for (const d of [1, 2]) {
    let soma = 0
    for (let i = 1; i <= 8 + d; i++) soma += Number(c[i - 1]) * (10 + d - i)
    const resto = ((soma * 10) % 11) % 10
    if (resto !== Number(c[8 + d])) return false
  }
  return true
}

export function emailValido(valor: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim())
}

export function dataCurta(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
