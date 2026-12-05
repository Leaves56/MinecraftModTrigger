import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { MainLayout } from './components/Layout';
import { Dashboard } from './components/Dashboard/Dashboard';
import { ModsPage } from './components/Mods/ModsPage';
import { ScreenSharePanel } from './components/ScreenShare/ScreenSharePanel';
import { ViewerPanel } from './components/Viewer/ViewerPanel';
import { IntegrationsPage } from './components/Integrations/IntegrationsPage';
import { SettingsPage } from './components/Settings/SettingsPage';
import './App.css';

function App() {
  return (
    <BrowserRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <MainLayout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/mods" element={<ModsPage />} />
          <Route path="/screen-share" element={<ScreenSharePanel />} />
          <Route path="/viewer" element={<ViewerPanel />} />
          <Route path="/integrations" element={<IntegrationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </MainLayout>
    </BrowserRouter>
  );
}

export default App;