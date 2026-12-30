import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TechniquePage } from './TechniquePage.tsx'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <TechniquePage />
    </main>
  </StrictMode>,
)
