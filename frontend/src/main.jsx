import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { installErrorCapture } from './lib/recentErrors'

// Uncaught errors are kept (the last 10) so a Feedback report can carry them.
installErrorCapture()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
