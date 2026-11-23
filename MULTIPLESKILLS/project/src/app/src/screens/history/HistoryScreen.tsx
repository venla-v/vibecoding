import { Route, Routes } from 'react-router-dom';
import ExerciseHistory from './ExerciseHistory';
import HistoryList from './HistoryList';
import SessionDetail from './SessionDetail';
import './history.css';

/** History tab: list (FR-21), /history/:id detail + edit (FR-17), /history/exercise/:exerciseId (FR-22). */
export default function HistoryScreen() {
  return (
    <Routes>
      <Route index element={<HistoryList />} />
      <Route path="exercise/:exerciseId" element={<ExerciseHistory />} />
      <Route path=":id" element={<SessionDetail />} />
    </Routes>
  );
}
