// Componente raíz: cabecera y router con las dos rutas.

import { BrowserRouter, Routes, Route, NavLink } from "react-router-dom";
import Home from "./pages/Home";
import Metodologia from "./pages/Metodologia";
import "./App.css";

export default function App() {
  return (
    <BrowserRouter>
      <main>
        <header>
          <h1>MiCA-Checker</h1>
          <nav className="topbar">
            <NavLink to="/" end>Inicio</NavLink>
            <NavLink to="/metodologia">Metodología</NavLink>
          </nav>
        </header>

        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/metodologia" element={<Metodologia />} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
