import { Route, Routes } from 'react-router-dom';
import TemplateEditor from './TemplateEditor';
import TemplateList from './TemplateList';
import './templates.css';

/** Templates tab: list (FR-6, FR-7 entry point), /templates/new and /templates/:id editor (FR-3..FR-5). */
export default function TemplatesScreen() {
  return (
    <Routes>
      <Route index element={<TemplateList />} />
      <Route path="new" element={<TemplateEditor />} />
      <Route path=":id" element={<TemplateEditor />} />
    </Routes>
  );
}
