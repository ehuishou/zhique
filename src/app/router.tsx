import { Link, Navigate, Route, Routes } from 'react-router-dom'
import GraphPage from '@features/graph/GraphPage'
import DiagnosisPage from '@features/diagnosis/DiagnosisPage'
import PlanPage from '@features/plan/PlanPage'
import PracticePage from '@features/practice/PracticePage'
import ReplayPage from '@features/replay/ReplayPage'
import { Layout } from './layout'
import SettingsPage from './settings/SettingsPage'
import MaterialsPage from './materials/MaterialsPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Navigate to="/graph" replace />} />
        <Route path="graph" element={<GraphPage />} />
        <Route path="diagnosis" element={<DiagnosisPage />} />
        <Route path="plan" element={<PlanPage />} />
        <Route path="practice" element={<PracticePage />} />
        <Route path="replay" element={<ReplayPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="materials" element={<MaterialsPage />} />
        <Route
          path="*"
          element={
            <section>
              <h1>页面不存在</h1>
              <p>这个地址没有对应的页面。</p>
              <Link to="/graph">返回知识图谱</Link>
            </section>
          }
        />
      </Route>
    </Routes>
  )
}
