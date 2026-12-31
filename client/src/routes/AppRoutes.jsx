import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout.jsx';
import { OverviewPage } from '../pages/OverviewPage.jsx';
import { ModulePlaceholderPage } from '../pages/ModulePlaceholderPage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';
import { ALL_NAV_ITEMS } from '../utils/navigation.js';

const moduleRoutes = ALL_NAV_ITEMS.filter((item) => item.path !== '/');

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<OverviewPage />} />
          {moduleRoutes.map((item) => (
            <Route
              key={item.key}
              path={item.path}
              element={<ModulePlaceholderPage item={item} />}
            />
          ))}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
