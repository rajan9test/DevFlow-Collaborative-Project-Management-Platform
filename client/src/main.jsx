import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { ToastProvider } from './ui/feedback/ToastProvider.jsx';
import { ThemeProvider } from './CONTEXT/ThemeContext.jsx';
import { PreferencesProvider } from './context/PreferencesContext.jsx';
import './styles.css';
import './ui/feedback/feedback.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><ThemeProvider><ErrorBoundary><ToastProvider><PreferencesProvider><BrowserRouter><App /></BrowserRouter></PreferencesProvider></ToastProvider></ErrorBoundary></ThemeProvider></React.StrictMode>
);