import { Route, Routes } from 'react-router'
import Inicio from './pages/Inicio'
import NaoEncontrada from './pages/NaoEncontrada'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Inicio />} />
      <Route path="*" element={<NaoEncontrada />} />
    </Routes>
  )
}
