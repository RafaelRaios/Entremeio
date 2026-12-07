import { Route, Routes } from 'react-router'
import RotaProtegida from './components/RotaProtegida'
import { ProvedorSessao } from './lib/sessao'
import DefinirSenha from './pages/DefinirSenha'
import Inicio from './pages/Inicio'
import Login from './pages/Login'
import NaoEncontrada from './pages/NaoEncontrada'
import SemAcesso from './pages/SemAcesso'
import DetalhePaciente from './pages/psicologa/DetalhePaciente'
import InicioPsicologa from './pages/psicologa/InicioPsicologa'
import NovoPaciente from './pages/psicologa/NovoPaciente'

export default function App() {
  return (
    <ProvedorSessao>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/definir-senha" element={<DefinirSenha />} />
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
        <Route path="*" element={<NaoEncontrada />} />
      </Routes>
    </ProvedorSessao>
  )
}
