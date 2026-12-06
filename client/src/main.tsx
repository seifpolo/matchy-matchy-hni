import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles.css';

// HNI brand font: Myriad Pro can only be used on websites through Adobe Fonts.
// Create an Adobe Fonts "web project" containing Myriad Pro and put its ID in VITE_ADOBE_FONTS_ID.
// Without it the game falls back to Century Gothic (if installed) or the device's system font.
const adobeFontsId = import.meta.env.VITE_ADOBE_FONTS_ID as string | undefined;
if (adobeFontsId && /^[a-z0-9]+$/i.test(adobeFontsId)) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://use.typekit.net/${adobeFontsId}.css`;
  document.head.appendChild(link);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
