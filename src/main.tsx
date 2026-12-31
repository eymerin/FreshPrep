import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './motion/motion.css'
import './index.css'
import { installPress } from './motion/motion'
import App from './App.tsx'

installPress()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
