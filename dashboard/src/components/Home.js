import React, { useState } from "react";
import { LedgerProvider } from "../context/LedgerContext";
import Dashboard from "./Dashboard";
import TopBar from "./TopBar";

const Home = () => {
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <LedgerProvider>
      <TopBar onOpenPalette={() => setPaletteOpen(true)} />
      <Dashboard paletteOpen={paletteOpen} setPaletteOpen={setPaletteOpen} />
    </LedgerProvider>
  );
};

export default Home;
