import { Route, Routes } from 'react-router'
import RotaProtegida from './components/RotaProtegida'
import { ProvedorSessao } from './lib/sessao'
import DefinirSenha from './pages/DefinirSenha'
import Entrar from './pages/Entrar'
import EscolherAcesso from './pages/EscolherAcesso'
import Inicio from './pages/Inicio'
import Login from './pages/Login'
import NaoEncontrada from './pages/NaoEncontrada'
import AtividadePaciente from './pages/paciente/AtividadePaciente'
import Configuracoes from './pages/paciente/Configuracoes'
import SemAcesso from './pages/SemAcesso'
import AtividadePsicologa from './pages/psicologa/AtividadePsicologa'
import NovaAtividade from './pages/psicologa/NovaAtividade'
import DetalhePaciente from './pages/psicologa/DetalhePaciente'
import InicioPsicologa from './pages/psicologa/InicioPsicologa'
import NovoPaciente from './pages/psicologa/NovoPaciente'

export default function App() {
  return (
    <ProvedorSessao>
      <Routes>
        <Route path="/login" element={<EscolherAcesso />} />
        <Route path="/login/paciente" element={<Login key="paciente" como="paciente" />} />
        <Route path="/login/psicologa" element={<Login key="psicologa" como="psicologa" />} />
        <Route path="/definir-senha" element={<DefinirSenha />} />
        <Route path="/entrar" element={<Entrar />} />
        <Route
          path="/sem-acesso"
          element={
            <RotaProtegida papel="desconhecido">
              <SemAcesso />
            </RotaProtegida>
          }
        />
        <Route
          path="/"
          element={
            <RotaProtegida papel="paciente">
              <Inicio />
            </RotaProtegida>
          }
        />
        <Route
          path="/p"
          element={
            <RotaProtegida papel="psicologa">
              <InicioPsicologa />
            </RotaProtegida>
          }
        />
        <Route
          path="/p/pacientes/novo"
          element={
            <RotaProtegida papel="psicologa">
              <NovoPaciente />
            </RotaProtegida>
          }
        />
        <Route
          path="/p/pacientes/:id"
          element={
            <RotaProtegida papel="psicologa">
              <DetalhePaciente />
            </RotaProtegida>
          }
        />
        <Route
          path="/a/:id"
          element={
            <RotaProtegida papel="paciente">
              <AtividadePaciente />
            </RotaProtegida>
          }
        />
        <Route
          path="/configuracoes"
          element={
            <RotaProtegida papel="paciente">
              <Configuracoes />
            </RotaProtegida>
          }
        />
        <Route
          path="/p/pacientes/:id/atividades/nova"
          element={
            <RotaProtegida papel="psicologa">
              <NovaAtividade />
            </RotaProtegida>
          }
        />
        <Route
          path="/p/atividades/:id"
          element={
            <RotaProtegida papel="psicologa">
              <AtividadePsicologa />
            </RotaProtegida>
          }
        />
        <Route path="*" element={<NaoEncontrada />} />
      </Routes>
    </ProvedorSessao>
  )
}
