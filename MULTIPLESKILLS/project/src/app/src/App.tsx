import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { basePath, routes } from './routes';
import { t } from './i18n';

export default function App() {
  return (
    <div className="app">
      <main className="content">
        <Routes>
          {routes.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          <Route path="*" element={<Navigate to={basePath(routes[0])} replace />} />
        </Routes>
      </main>
      <nav className="tabbar" aria-label={t('nav.label')}>
        {routes
          .filter((r) => r.tab)
          .map((r) => (
            <NavLink key={r.path} to={basePath(r)} className="tab">
              <span aria-hidden="true" className="tab-icon">{r.tab!.icon}</span>
              <span>{t(r.tab!.label)}</span>
            </NavLink>
          ))}
      </nav>
    </div>
  );
}
